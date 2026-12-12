import {BlockUnit,StimBank,SubInfo,TaskSettings,TrialBuilder,mountTaskApp,next_trial_id,parsePsyflowConfig,reset_trial_counter,type CompiledTrial} from 'psyflow-web';
import {run_trial} from './src/run_trial';
import {makePlans,validateSubjectId,type Settings,type Offsets} from './src/utils';

export function buildTrials(settings:Settings,stimBank:StimBank):CompiledTrial[]{
  reset_trial_counter();const trials:CompiledTrial[]=[];
  const wait=(id:string)=>{
    const trial=new TrialBuilder({trial_id:id,block_id:id,trial_index:-1,condition:id}).excludeFromReduced();
    trial.unit(id).addStim(stimBank.get(id)).waitAndContinue({keys:[String(settings.continue_key)]});trials.push(trial.build());
  };
  if (settings.total_blocks !== 1 || settings.passes !== 2 || settings.condition_weights != null)
    throw new Error('Use one unweighted block replayed in two passes');
  settings.block_seed=[Number(settings.overall_seed)+validateSubjectId(settings.subject_id)];
  const block=new BlockUnit({block_id:'jas',block_idx:0,settings,n_trials:Number(settings.total_trials)});
  block.generate_conditions({func:makePlans,args:[settings.item_ids as string[],settings.distance_offsets as Offsets]});
  settings.assigned_plans=[...block.conditions];
  const pairs=block.conditions.map((condition,index)=>({trial_id:next_trial_id(),block_id:'jas',trial_index:index,condition}));
  wait('instruction');
  for(const meta of pairs){
    const trial=new TrialBuilder(meta).excludeFromReduced();
    run_trial(trial,meta.condition,{settings,stimBank,passName:'initial'});trials.push(trial.build());
  }
  wait('transition');
  for(const meta of pairs){
    const trial=new TrialBuilder(meta);
    run_trial(trial,meta.condition,{settings,stimBank,passName:'revision'});trials.push(trial.build());
  }
  wait('good_bye');return trials;
}

export async function main(root:HTMLElement):Promise<unknown>{
  const response=await fetch(new URL('./config/config.yaml',import.meta.url));
  if(!response.ok)throw new Error(`Config load failed: ${response.status}`);
  const parsed=parsePsyflowConfig(await response.text(),import.meta.url);
  const settings=TaskSettings.from_dict(parsed.task_config) as Settings;settings.triggers=parsed.trigger_config;
  const subInfo=new SubInfo(parsed.subform_config),stimBank=new StimBank(parsed.stim_config);
  return mountTaskApp({root,task_id:'H000139-judge-advisor-task',task_name:String(settings.task_name),settings,subInfo,stimBank,
    buildTrials:()=>buildTrials(settings,stimBank)});
}
export default main;
