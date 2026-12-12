import {set_trial_context,type TrialBuilder,type StimBank,type TrialSnapshot} from 'psyflow-web';
import {decodePlan,entryOutcome,makeAdvice,scorePair,type Settings,type Item} from './utils';

export function run_trial(trial:TrialBuilder,condition:string,{settings,stimBank,passName}:{settings:Settings;stimBank:StimBank;passName:'initial'|'revision'}):TrialBuilder {
  const plan=decodePlan(condition),item=(settings.items as Record<string,Item>)[plan.itemId],triggers=settings.triggers as Record<string,number>;
  const initialValue=(snapshot:TrialSnapshot)=>(snapshot.trial_state.initial_value??null) as number|null;
  const adviceFor=(snapshot:TrialSnapshot)=>makeAdvice(initialValue(snapshot),item.truth,plan.direction,plan.offset,Number(settings.numeric_limit));
  const available=(snapshot:TrialSnapshot)=>adviceFor(snapshot).advice_value!==null;
  if(passName==='initial'){
    Object.entries({block_idx:0,item_id:plan.itemId,assigned_condition:plan.cell,distance:plan.distance,requested_direction:plan.direction,
      subject_id:Number(settings.subject_id),schedule_seed:settings.block_seed[0],
      run_mode:settings.preview_mode==='demo'?'demo':'human',synthetic_fixture:settings.preview_mode==='demo',
      requested_offset:plan.offset,truth:item.truth,material_version:settings.material_version,advice_provenance:settings.advice_provenance})
      .forEach(([key,value])=>trial.setTrialState(key,value));
  }else{
    const unavailable=trial.unit('unavailable').when(snapshot=>!available(snapshot)).addStim(stimBank.get_and_format('question',{question:item.question}),stimBank.get('unavailable'));
    set_trial_context(unavailable,{trial_id:trial.trial_id,phase:'unavailable',deadline_s:Number(settings.unavailable_duration),valid_keys:[],block_id:trial.block_id,condition_id:condition,stim_id:'question+unavailable'});
    unavailable.show({duration:Number(settings.unavailable_duration),onset_trigger:triggers.unavailable_onset}).to_dict();
    const advice=trial.unit('advice').when(available).addStim(stimBank.get_and_format('question',{question:item.question}),
      snapshot=>stimBank.get_and_format('own_estimate',{initial:initialValue(snapshot)}),
      snapshot=>stimBank.get_and_format('recommendation',{advice:adviceFor(snapshot).advice_value}),stimBank.get('provenance'));
    set_trial_context(advice,{trial_id:trial.trial_id,phase:'advice',deadline_s:Number(settings.advice_duration),valid_keys:[],block_id:trial.block_id,condition_id:condition,
      stim_id:'question+own_estimate+recommendation+provenance',task_factors:{item_id:plan.itemId,advice_value:(snapshot:TrialSnapshot)=>adviceFor(snapshot).advice_value,actual_delta:(snapshot:TrialSnapshot)=>adviceFor(snapshot).actual_delta}});
    advice.show({duration:Number(settings.advice_duration),onset_trigger:triggers.advice_onset}).to_dict();
  }
  const phase=passName==='initial'?'initial':'final',duration=Number(settings[`${phase}_duration`]);
  const entry=trial.unit(phase).when(snapshot=>passName==='initial'||available(snapshot)).addStim(stimBank.get_and_format('question',{question:item.question}),
    stimBank.get(`${phase}_label`),stimBank.get(`${phase}_editor`),stimBank.get(`${phase}_hint`));
  if(phase==='final')entry.addStim(snapshot=>stimBank.get_and_format('final_own',{initial:initialValue(snapshot)}),
    snapshot=>stimBank.get_and_format('final_advice',{advice:adviceFor(snapshot).advice_value}),stimBank.get('final_provenance'));
  set_trial_context(entry,{trial_id:trial.trial_id,phase,deadline_s:duration,valid_keys:[String(settings.submit_key)],block_id:trial.block_id,
    condition_id:condition,stim_id:`${phase}_entry`,task_factors:{item_id:plan.itemId,pass_name:passName}});
  entry.captureResponse({keys:[String(settings.submit_key)],duration,terminate_on_response:true,onset_trigger:triggers[`${phase}_onset`],
    response_trigger:triggers[`${phase}_submit`],timeout_trigger:triggers[`${phase}_timeout`]}).to_dict();
  const saved=trial.unit(`${phase}_saved`).when(snapshot=>passName==='initial'||available(snapshot)).addStim(stimBank.get('saved'));
  set_trial_context(saved,{trial_id:trial.trial_id,phase:`${phase}_saved`,deadline_s:Number(settings.saved_duration),valid_keys:[],block_id:trial.block_id,condition_id:condition,stim_id:'saved'});
  saved.show({duration:Number(settings.saved_duration),onset_trigger:triggers[`${phase}_saved_onset`]}).to_dict();
  trial.finalize((snapshot,_runtime,helpers)=>{
    const unit=snapshot.units[phase],entryResult=entryOutcome(unit?.response_text,
      unit?.response===(settings.submit_key==='return'?'enter':settings.submit_key),unit?.rt,Number(settings.numeric_limit),Number(settings.plausible_year_min),Number(settings.plausible_year_max));
    if(phase==='final'&&!available(snapshot))entryResult.status='not_presented';
    Object.entries(entryResult).forEach(([key,value])=>helpers.setTrialState(`${phase}_${key}`,value));
    helpers.setTrialState('pair_complete',phase==='final');
    if(phase==='final'){
      const advice=adviceFor(snapshot);
      Object.entries(advice).forEach(([key,value])=>helpers.setTrialState(key,value));
      Object.entries(scorePair(initialValue(snapshot),advice.advice_value,entryResult.value,item.truth)).forEach(([key,value])=>helpers.setTrialState(key,value));
    }
  });
  return trial;
}
