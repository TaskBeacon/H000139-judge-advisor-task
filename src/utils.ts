import {PythonRandom,type TaskSettings} from 'psyflow-web';
export type Settings=TaskSettings&Record<string,unknown>;
export type Item={question:string;truth:number;source_url:string};
export type Offsets=Record<string,number[]>;

export function validateSubjectId(value:unknown):number {
  const text=String(value);
  if(!/^[1-9][0-9]{2}$/.test(text)||Number(text)<101)throw new Error('subject_id must be an integer from101to999');
  return Number(text);
}

export function makePlans(nTrials:number,labels:string[],itemIds:string[],offsets:Offsets,seed:number):string[]{
  const distances=['near','intermediate','far'];
  const expected=distances.flatMap(level=>[level+'_toward',level+'_away']);
  if(labels.length!==expected.length||!expected.every(cell=>labels.includes(cell)))
    throw new Error('Each of the six distance and direction cells must occur once');
  for(const level of distances){
    const values=offsets[level];
    if(!Array.isArray(values)||!values.length||!values.every(value=>Number.isSafeInteger(value)&&value>0))
      throw new Error(level+' offsets must be positive integer years');
  }
  if(nTrials<=0||nTrials!==itemIds.length||nTrials%labels.length)throw new Error('Item count must equal n_trials and balance all six cells');
  if(new Set(itemIds).size!==itemIds.length)throw new Error('Items cannot repeat within a participant');
  const rng=new PythonRandom(seed),items=rng.shuffle([...itemIds]);
  const cells=rng.shuffle(Array.from({length:nTrials/labels.length},()=>labels).flat());
  return items.map((item,index)=>{const cell=cells[index],distance=cell.slice(0,cell.lastIndexOf('_')),choices=offsets[distance];
    return `${item}|${cell}|${choices[rng.randBelow(choices.length)]}`;});
}

export function decodePlan(plan:string){
  const [itemId,cell,rawOffset]=plan.split('|'),split=cell.lastIndexOf('_');
  return {itemId,cell,distance:cell.slice(0,split),direction:cell.slice(split+1),offset:Number(rawOffset)};
}

export function parseInteger(raw:unknown,limit:number):{value:number|null;status:string}{
  const text=String(raw??'').trim();
  if(!text)return {value:null,status:'blank'};
  if(!/^[+-]?[0-9]+$/.test(text))return {value:null,status:'invalid_format'};
  const significant=text.replace(/^[+-]/,'').replace(/^0+/,'');
  if(significant.length>10)return {value:null,status:'out_of_range'};
  const value=Number(text);
  if(!Number.isFinite(value)||Math.abs(value)>limit)return {value:null,status:'out_of_range'};
  return {value:Object.is(value,-0)?0:value,status:'valid'};
}

export function entryOutcome(raw:unknown,submitted:boolean,rt:unknown,limit:number,plausibleMin:number,plausibleMax:number){
  const text=String(raw??''),parsed=parseInteger(text,limit),valid=submitted&&parsed.status==='valid';
  return {raw_text:text,submitted,rt:rt??null,draft_value:parsed.value,value:valid?parsed.value:null,valid,
    status:submitted?parsed.status:'timeout',plausible_year:valid?parsed.value!>=plausibleMin&&parsed.value!<=plausibleMax:null};
}

export function makeAdvice(initial:number|null,truth:number,direction:string,offset:number,limit:number){
  const result:{advice_value:number|null;advice_status:string;requested_offset:number;requested_direction:string;
    actual_delta:number|null;initial_equals_truth:boolean|null;realized_direction:string|null;advice_absolute_error:number|null;advice_accuracy_gain:number|null}=
    {advice_value:null,advice_status:'initial_unavailable',requested_offset:offset,requested_direction:direction,actual_delta:null,
      initial_equals_truth:null,realized_direction:null,advice_absolute_error:null,advice_accuracy_gain:null};
  if(initial===null)return result;
  const tie=initial===truth,towardSign=initial<=truth?1:-1,delta=(direction==='toward'?towardSign:-towardSign)*offset,advice=initial+delta;
  Object.assign(result,{initial_equals_truth:tie,actual_delta:delta,realized_direction:tie?'from_truth_tie':direction});
  if(Math.abs(advice)>limit){result.advice_status='advice_out_of_range';return result;}
  return Object.assign(result,{advice_value:advice,advice_status:'available',advice_absolute_error:Math.abs(advice-truth),advice_accuracy_gain:Math.abs(initial-truth)-Math.abs(advice-truth)});
}

export function scorePair(initial:number|null,advice:number|null,final:number|null,truth:number){
  const result:{signed_revision:number|null;absolute_revision:number|null;signed_advice_distance:number|null;absolute_advice_distance:number|null;
    weight_of_advice:number|null;absolute_revision_ratio:number|null;self_weight:number|null;weight_status:string;primary_eligible:boolean;
    initial_absolute_error:number|null;final_absolute_error:number|null;accuracy_gain:number|null}=
    {signed_revision:null,absolute_revision:null,signed_advice_distance:null,absolute_advice_distance:null,weight_of_advice:null,
      absolute_revision_ratio:null,self_weight:null,weight_status:'missing_value',primary_eligible:false,
      initial_absolute_error:initial===null?null:Math.abs(initial-truth),final_absolute_error:final===null?null:Math.abs(final-truth),accuracy_gain:null};
  if(initial!==null&&advice!==null)Object.assign(result,{signed_advice_distance:advice-initial,absolute_advice_distance:Math.abs(advice-initial)});
  if(initial!==null&&final!==null)Object.assign(result,{signed_revision:final-initial,absolute_revision:Math.abs(final-initial),accuracy_gain:Math.abs(initial-truth)-Math.abs(final-truth)});
  if(initial===null||advice===null||final===null)return result;
  const denominator=advice-initial;
  if(denominator===0){result.weight_status='zero_advice_distance';return result;}
  const weight=(final-initial)/denominator;
  return Object.assign(result,{weight_of_advice:weight,self_weight:1-weight,absolute_revision_ratio:Math.abs(final-initial)/Math.abs(denominator),weight_status:'defined',primary_eligible:true});
}
