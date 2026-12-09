import {Session} from '../godot/bridge/session.mjs';
import {exportSave,selectPlayer} from './storage.mjs';
import {startSavedPlan} from '../godot/bridge/plan-start.mjs';
import {isMobileLayout,stageMetrics} from './layout.mjs';
import './speech.mjs';

let session;
const ready=Promise.resolve().then(()=>{
  selectPlayer(null);
  session=new Session('/learning.json',{drawOnly:true});
});
ready.catch(error=>{window.WordGameError='无法读取学习存档：'+error.message;});

// 网页自定义学习计划：覆盖游戏内写死的每轮词数 / 每日目标按钮。
// 与学习存档分开存放，换浏览器或清缓存后回到游戏默认值。
const planKey='liuxiaoyan-action:pages:'+new URL('.',location.href).pathname+'plan-custom';
const validBatch=n=>Number.isInteger(n)&&n>=1&&n<=100;
const validGoal=n=>Number.isInteger(n)&&n>=1&&n<=1000;
function readCustomPlan(){
  try{
    const raw=localStorage.getItem(planKey);
    if(!raw)return null;
    const value=JSON.parse(raw);
    return validBatch(value.batch)&&validGoal(value.goal)?{batch:value.batch,goal:value.goal}:null;
  }catch{return null;}
}
function overridePlan(action,payload){
  const custom=readCustomPlan();
  if(custom&&(action==='book_plan_save'||action==='mobile_plan_start'))
    return {...payload,batch:custom.batch,goal:custom.goal};
  return payload;
}

window.WordGame={
  ready,
  connect:()=>ready,
  isMobileLayout,
  stageMetrics,
  command(json){
    try{
      if(!session)throw Error(window.WordGameError||'学习存档尚未载入。');
      const {action='state',payload={}}=JSON.parse(json);
      session.phoneLayout=Boolean(window.WordToyMobile);
      const finalPayload=overridePlan(action,payload);
      if(action==='mobile_plan_start'){
        const result=startSavedPlan(session,finalPayload);
        return JSON.stringify({ok:true,...result,uiAction:'daily_start'});
      }
      if(action==='mobile_boss_start'){
        if(session.state&&!session.state.outcome)throw Error('请先完成当前行动。');
        session.study.configure({mobileAnswerMode:finalPayload.answerMode});
        const result=session.command('boss_start',{id:finalPayload.id,difficulty:finalPayload.difficulty});
        return JSON.stringify({ok:true,...result,uiAction:'boss_start'});
      }
      const result=session.command(action,finalPayload);
      return JSON.stringify({ok:true,...result,...(action==='favorite_review'?{uiAction:'study_start'}:{})});
    }catch(error){return JSON.stringify({ok:false,error:error.message});}
  },
  getPlan(){
    const settings=session?.study?.data?.settings??{};
    const custom=readCustomPlan();
    return JSON.stringify({batch:custom?.batch??settings.batch??10,goal:custom?.goal??settings.goal??20,custom:!!custom});
  },
  setPlan(batch,goal){
    try{
      if(!Number.isInteger(batch)||!validBatch(batch))throw Error('每轮词数需为 1-100 的整数。');
      if(!Number.isInteger(goal)||!validGoal(goal))throw Error('每日目标需为 1-1000 的整数。');
      if(session)session.command('study_settings',{batch,goal});
      localStorage.setItem(planKey,JSON.stringify({batch,goal}));
      return JSON.stringify({ok:true,batch,goal});
    }catch(error){return JSON.stringify({ok:false,error:error.message});}
  },
  clearPlan(){
    localStorage.removeItem(planKey);
    return JSON.stringify({ok:true});
  },
  backup:exportSave,
  status(){return JSON.stringify({ready:!!session,error:window.WordGameError??'',storage:'browser-local'});}
};
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&session)session.command('pause',{value:true});
});
