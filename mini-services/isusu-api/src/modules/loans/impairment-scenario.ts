import type {portfolioMonitor} from './portfolio-monitor';
/** Explicit principal-only sensitivity analysis. No impairment accounting policy is inferred. */
export function impairmentScenario(report:ReturnType<typeof portfolioMonitor>,ratesBps:number[],rationale:string){
 const note=rationale.trim();if(ratesBps.length!==5||ratesBps.some(n=>!Number.isInteger(n)||n<0||n>10000)||note.length<10||note.length>500||report.buckets.length!==5)throw Error('Invalid scenario assumptions');
 if(report.eligibleCount===0)throw Error('No verified contractual exposure');
 const buckets=report.buckets.map((b,i)=>{if(!Number.isSafeInteger(b.principalP)||b.principalP<0)throw Error('Invalid bucket principal');return {...b,rateBps:ratesBps[i],scenarioP:Number((BigInt(b.principalP)*BigInt(ratesBps[i])+5000n)/10000n)};});
 const principalP=buckets.reduce((n,b)=>n+b.principalP,0),scenarioP=buckets.reduce((n,b)=>n+b.scenarioP,0);if(!Number.isSafeInteger(scenarioP)||principalP!==report.principalP||scenarioP>principalP)throw Error('Scenario arithmetic limit');
 return {status:'principal_loss_sensitivity_only',authorization:'not_authorized',evidenceFingerprint:report.evidenceFingerprint,asOf:report.asOf,recordCount:report.recordCount,eligibleCount:report.eligibleCount,excludedCount:report.excludedCount,coverage:report.coverage,principalP,scenarioP,buckets,rationale:note,limitations:['Rates are supplied assumptions, not approved provisioning rates or a regulatory rule.','Principal-only bucket-level sensitivity rounded once per bucket; no interest, probability-weighted discounted cash flows, collateral, recovery estimates or forward-looking scenarios.','Excluded records may contain additional exposure. No accounting allowance, write-off, approval or journal posting is authorized.']};
}
