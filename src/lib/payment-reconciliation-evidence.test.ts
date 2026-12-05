import {test,expect} from 'bun:test';
import {parsePaymentEvidence} from './payment-reconciliation-evidence';
const zero={pending:0,processing:0,success:0,failed:0,cancelled:0,expired:0,review:0};
const bucket={mode:'sandbox',total:1,statusCounts:{...zero,success:1},recordedLinkMatches:1,unresolved:0,exceptions:0,terminalWithoutSettlement:0};
const empty={...bucket,mode:'live',total:0,statusCounts:zero,recordedLinkMatches:0};
const value={scope:'recorded_payment_reconciliation_evidence_only',authorization:'not_authorized',asOf:'2026-12-05T00:00:00Z',coverage:'recorded_rows_only',total:1,buckets:[bucket,empty]};
test('reconciliation projection verifies counts and separates modes',()=>{const r=parsePaymentEvidence(value);expect(r.buckets[0].recordedLinkMatches).toBe(1);expect(r.buckets[1].total).toBe(0);expect(r.total).toBe(1);});
test('malformed or overstated evidence rejected',()=>{for(const bad of [{...value,authorization:'authorized'},{...value,total:2},{...value,coverage:'empty'},{...value,buckets:[bucket,bucket]},{...value,buckets:[{...bucket,recordedLinkMatches:0},empty]},{...value,buckets:[{...bucket,statusCounts:{...zero,pending:1}},empty]},{...value,buckets:[{...bucket,exceptions:-1},empty]}])expect(()=>parsePaymentEvidence(bad)).toThrow();});
test('empty is not a verified settlement',()=>{expect(parsePaymentEvidence({...value,total:0,coverage:'empty',buckets:[{...empty,mode:'sandbox'},empty]}).coverage).toBe('empty');});
