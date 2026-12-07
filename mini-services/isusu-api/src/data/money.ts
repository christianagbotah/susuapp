/** Shared amount boundary. Integer minor units fit the database's signed Int.
 * Never silently round a fractional pesewa or coerce a non-number input. */
export const MAX_AMOUNT_P=2147483647;
export function exactPesewas(value:unknown):number{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw new RangeError('Invalid monetary amount');
 const scaled=value*100,minor=Math.round(scaled);
 // Allow binary representation error, not intentionally fractional pesewas.
 const tolerance=Math.min(0.000001,Math.max(1,Math.abs(scaled))*Number.EPSILON*2);
 if(!Number.isSafeInteger(minor)||minor>MAX_AMOUNT_P||Math.abs(scaled-minor)>tolerance)
   throw new RangeError('Amount must be within storage range and precise to two decimals');
 return minor===0?0:minor;
}
