import {accountCatalog,catalogVersion} from './account-catalog';

type Candidate={code:string;name:string;type:string;normalSide:string;legacyNames:readonly string[]};
export function candidateIndex(catalog:readonly Candidate[]){
 const labels=new Map<string,{code:string;name:string;type:string;normalSide:string;match:'canonical'|'legacy'}>();
 const codes=new Set<string>();
 for(const a of catalog){if(!/^\d{4}$/.test(a.code)||codes.has(a.code))throw Error('Ambiguous catalog code');codes.add(a.code);
  for(const [i,name] of [a.name,...a.legacyNames].entries()){if(!name.trim()||name!==name.trim())throw Error('Invalid catalog label');const label=`${a.code} ${name}`;if(labels.has(label))throw Error('Ambiguous catalog label');labels.set(label,{code:a.code,name:a.name,type:a.type,normalSide:a.normalSide,match:i===0?'canonical':'legacy'});}
 }
 return {labels,codes};
}
export function accountMappingCoverage(accounts:readonly {account:string}[]){
 const {labels,codes}=candidateIndex(accountCatalog);let canonical=0,legacy=0,unmapped=0,conflicting=0;const seen=new Set<string>();
 const rows=accounts.map(({account})=>{if(seen.has(account))throw Error('Duplicate stored label');seen.add(account);const match=labels.get(account);if(match){if(match.match==='canonical')canonical++;else legacy++;return {account,status:match.match,candidate:match};}const code=/^(\d{4}) /.exec(account)?.[1];if(code&&codes.has(code)){conflicting++;return {account,status:'label_conflict',candidate:null};}unmapped++;return {account,status:'unmapped',candidate:null};});
 return {status:'candidate_mapping_only',authorization:'not_authorized',catalogVersion,canonical,legacy,unmapped,conflicting,rows};
}
