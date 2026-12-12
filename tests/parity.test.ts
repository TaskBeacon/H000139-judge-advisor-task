import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parsePsyflowConfig,TaskSettings,StimBank,TrialBuilder,ExecutionRecorder,PsyflowStagePlugin,resolveValue,type CompiledTrial,type RawStageRow} from 'psyflow-web';
import {buildTrials} from '../main';
import {run_trial} from '../src/run_trial';
import {makePlans,entryOutcome,makeAdvice,scorePair,decodePlan,type Settings,type Offsets} from '../src/utils';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),source=path.resolve(root,'../T000139-judge-advisor-task');
const configText=fs.readFileSync(`${root}/config/config.yaml`,'utf8'),cfg=parsePsyflowConfig(configText);
const create=(sid=139)=>{const settings=TaskSettings.from_dict(cfg.task_config) as Settings;settings.triggers=cfg.trigger_config;settings.add_subinfo({subject_id:sid});return settings;};
const settings=create(),bank=new StimBank(cfg.stim_config);
const schedules:{subject_id:number;plans:string[]}[]=JSON.parse(fs.readFileSync(`${root}/references/validation/python_schedule.json`,'utf8'));

function store(recorder:ExecutionRecorder,trial:CompiledTrial,phase:string,result:Record<string,unknown>){
  const raw:RawStageRow={trial_id:trial.trial_id,block_id:trial.block_id,trial_index:trial.trial_index,condition:trial.condition,
    condition_id:trial.condition,unit_label:phase,phase,op:'capture_response',stim_id:`${phase}_entry`,deadline_s:45,valid_keys:['return'],
    onset_time:1,onset_time_global:1,close_time:2,close_time_global:2,duration:45,response:(result.response??null) as string|null,
    key_press:!!result.response,rt:(result.rt??null) as number|null,response_time:null,response_time_global:null,hit:null,
    timeout_triggered:!result.response,timeout_time:null,task_factors:null,extra_data:{response_text:result.response_text}};
  recorder.storeStageResult(trial,phase,result,raw,true);
}

function pair(condition='panama|near_away|20'){
  const meta={trial_id:77,block_id:'jas',trial_index:0,condition};
  const first=new TrialBuilder(meta).excludeFromReduced(),second=new TrialBuilder(meta);
  run_trial(first,condition,{settings,stimBank:bank,passName:'initial'});
  run_trial(second,condition,{settings,stimBank:bank,passName:'revision'});
  return [first.build(),second.build()] as const;
}

describe('T/H139 paired JAS semantics',()=>{
  it('preserves config bytes and actual Python plans for multiple seeds',()=>{
    expect(configText).toBe(fs.readFileSync(`${source}/config/config.yaml`,'utf8'));
    for(const test of schedules){const s=create(test.subject_id);expect(makePlans(12,s.conditions,s.item_ids as string[],s.distance_offsets as Offsets,Number(s.overall_seed)+test.subject_id)).toEqual(test.plans);
      const trials=buildTrials(s,bank);
      expect(trials.filter(t=>!t.exclude_from_reduced).map(t=>t.condition)).toEqual(test.plans);
      expect(s.block_seed).toEqual([139031+test.subject_id]);
      expect(trials[1].trial_state).toMatchObject({subject_id:test.subject_id,schedule_seed:139031+test.subject_id,run_mode:'human',synthetic_fixture:false});}
  });
  it('identifies demo pairs even when the same ID is valid in production',()=>{
    const s=create(999);
    s.preview_mode='demo';
    const trials=buildTrials(s,bank),recorder=new ExecutionRecorder();
    const first=trials[1],second=trials[14];
    recorder.ensureTrial(first);recorder.ensureTrial(second);
    store(recorder,first,'initial',{response_text:'1900',response:'enter',rt:.2});recorder.finalizeTrial(first);
    store(recorder,second,'final',{response_text:'1910',response:'enter',rt:.3});
    expect(recorder.finalizeTrial(second)).toMatchObject({subject_id:999,schedule_seed:140030,run_mode:'demo',synthetic_fixture:true});
  });
  it('rejects duplicate or missing cells and invalid offset sets before sampling',()=>{
    const s=create(),items=s.item_ids as string[],offsets=s.distance_offsets as Offsets;
    for(const cells of [[],s.conditions.slice(0,5),[...s.conditions.slice(0,5),s.conditions[0]]])
      expect(()=>makePlans(12,cells,items,offsets,139170)).toThrow(/six/);
    for(const near of [[],[0],[-15],[15.5]])
      expect(()=>makePlans(12,s.conditions,items,{...offsets,near},139170)).toThrow(/offsets/);
    s.passes=1;
    expect(()=>buildTrials(s,bank)).toThrow(/two passes/);
  });
  it('has every initial segment before transition and every revision, sharing exactly twelve IDs',()=>{
    const trials=buildTrials(settings,bank);expect(trials).toHaveLength(27);
    expect(trials[0].condition).toBe('instruction');expect(trials[13].condition).toBe('transition');expect(trials[26].condition).toBe('good_bye');
    for(let i=1;i<=12;i++){
      expect(trials[i].units.map(u=>u.unit_label)).toEqual(['initial','initial_saved']);expect(trials[i].exclude_from_reduced).toBe(true);
      expect(trials[i+13].units.map(u=>u.unit_label)).toEqual(['unavailable','advice','final','final_saved']);
      expect(trials[i].trial_id).toBe(trials[i+13].trial_id);expect(trials[i].condition).toBe(trials[i+13].condition);
      expect(trials[i].units[0].duration).toBe(45);expect(trials[i+13].units[1].duration).toBe(3);expect(trials[i+13].units[2].duration).toBe(45);
    }
  });
  it('matches all recorded native run_trial branch outcomes with real shared recorder accumulation',()=>{
    const cases:{raw_initial:string;raw_final:string;responses:Record<string,string|null>;outcome:Record<string,unknown>}[]=JSON.parse(fs.readFileSync(`${root}/references/validation/python_trial_cases.json`,'utf8'));
    for(const test of cases){
      const [first,second]=pair(),recorder=new ExecutionRecorder();recorder.ensureTrial(first);recorder.ensureTrial(second);
      const initialKey=test.responses.initial===null?null:'enter';
      store(recorder,first,'initial',{response_text:test.raw_initial,response:initialKey,rt:initialKey ? .25 : null});recorder.finalizeTrial(first);
      expect(recorder.getReducedRows()).toHaveLength(0);
      const snapshot=recorder.buildSnapshot(first.trial_id),showAdvice=resolveValue(second.units[1].when!,snapshot,recorder);
      expect(showAdvice).toBe(test.outcome.advice_status==='available');
      if(showAdvice){const finalKey=test.responses.final===null?null:'enter';store(recorder,second,'final',{response_text:test.raw_final,response:finalKey,rt:finalKey ? .25 : null});}
      const final=recorder.finalizeTrial(second);
      const keys=['initial_value','initial_raw_text','initial_draft_value','initial_valid','initial_status','final_value','final_raw_text','final_draft_value','final_valid','final_status',
        'advice_value','advice_status','actual_delta','initial_equals_truth','realized_direction','advice_accuracy_gain','signed_revision','absolute_revision',
        'weight_of_advice','absolute_revision_ratio','self_weight','weight_status','primary_eligible','accuracy_gain','pair_complete'];
      for(const key of keys)expect(final[key],`${key} for ${test.raw_initial}/${test.raw_final}`).toEqual(test.outcome[key]);
      expect(final.initial_response_text).toBe(test.raw_initial);expect(recorder.getReducedRows()).toHaveLength(1);
      expect(recorder.getRawRows().filter(r=>r.unit_label==='initial')).toHaveLength(1);
    }
  });
  it('retains negative and above-one weights, undefined denominator and legalzero/negativeyears',()=>{
    expect(scorePair(1900,1920,1890,1914).weight_of_advice).toBe(-.5);
    expect(scorePair(1900,1920,1940,1914).weight_of_advice).toBe(2);
    expect(scorePair(1900,1900,1910,1914)).toMatchObject({weight_of_advice:null,weight_status:'zero_advice_distance'});
    expect(entryOutcome('0',true,.2,1e9,1000,2026).value).toBe(0);
    expect(entryOutcome('-1',true,.2,1e9,1000,2026).value).toBe(-1);
    expect(entryOutcome('0'.repeat(5000)+'1900',true,.2,1e9,1000,2026).value).toBe(1900);
    expect(entryOutcome('1900',false,null,1e9,1000,2026)).toMatchObject({value:null,draft_value:1900,status:'timeout'});
    expect(makeAdvice(1e9,1914,'away',75,1e9)).toMatchObject({advice_value:null,advice_status:'advice_out_of_range',actual_delta:75});
  });
  it('real DOM Enter through both task phases produces a paired >1 WOA without losing initial raw data',async()=>{
    const [first,second]=pair('panama|near_toward|20'),recorder=new ExecutionRecorder();recorder.ensureTrial(first);recorder.ensureTrial(second);
    for(const [trial,phase,value] of [[first,'initial','0'],[second,'final','40']] as const){
      const stage=trial.units.find(u=>u.unit_label===phase)!;
      const display=document.createElement('div');document.body.appendChild(display);
      const plugin=new PsyflowStagePlugin({} as never);
      const pending=plugin.trial(display,{stage,resolve_stage:()=>({context:{trial_id:77,phase,deadline_s:45,valid_keys:['return']},
        duration:45,min_wait:0,response_cfg:stage.response_cfg,stimuli:[{stim_id:`${phase}_editor`,spec:bank.resolve(`${phase}_editor`)}]})} as never);
      const input=display.querySelector<HTMLInputElement>('input[data-psyflow-text-entry="true"]')!;
      expect(input.value).toBe('');input.value=value;input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}));
      const result=await pending;expect(result.response).toBe('enter');expect(result.response_text).toBe(value);expect(result.timeout_triggered).toBe(false);
      store(recorder,trial,phase,{...result});recorder.finalizeTrial(trial);display.remove();
    }
    const row=recorder.getReducedRows()[0];expect(recorder.getReducedRows()).toHaveLength(1);
    expect(row).toMatchObject({initial_value:0,initial_response_text:'0',initial_response:'enter',advice_value:20,final_value:40,weight_of_advice:2,primary_eligible:true});
    expect(recorder.getRawRows().map(r=>r.extra_data.response_text)).toEqual(['0','40']);
  });
  it('has no defaults or truth renderers and never presents advice for an invalid initial',()=>{
    expect(bank.resolve('initial_editor')).toMatchObject({text:''});expect(bank.resolve('final_editor')).toMatchObject({text:''});
    expect(JSON.stringify(cfg.stim_config)).not.toContain('{truth}');
    const [first,second]=pair(),recorder=new ExecutionRecorder();recorder.ensureTrial(first);store(recorder,first,'initial',{response_text:'bad',response:'enter',rt:.2});recorder.finalizeTrial(first);
    const snapshot=recorder.buildSnapshot(77);
    expect(resolveValue(second.units[0].when!,snapshot,recorder)).toBe(true);
    for(const stage of second.units.slice(1))expect(resolveValue(stage.when!,snapshot,recorder)).toBe(false);
    expect(recorder.getRawRows()[0].extra_data.response_text).toBe('bad');
  });
  it('balances every subject with no item duplication or hidden within-trial random factors',()=>{
    for(let sid=101;sid<=999;sid++){
      const plans=makePlans(12,settings.conditions,settings.item_ids as string[],settings.distance_offsets as Offsets,139031+sid);
      expect(new Set(plans.map(p=>decodePlan(p).itemId)).size).toBe(12);
      for(const cell of settings.conditions)expect(plans.filter(p=>decodePlan(p).cell===cell)).toHaveLength(2);
    }
  });
});
