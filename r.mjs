function roundCardAmount(amount) {
  if (!Number.isFinite(amount)) return amount;
  const cents = Math.round(amount * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents - whole * 100;
  if (frac >= 1 && frac <= 50) return whole;
  if (frac >= 95) return whole + 1;
  return amount;
}
const cases = [
  [16.01,16],[55.01,55],[10.01,10],[46.01,46],[28.01,28],[22.99,23],
  [31.99,32],[49.99,50],[34.99,35],[20.99,21],[20.95,21],[20.94,20.94],
  [21.50,21],[21.51,21.51],[21.60,21.6],[33.00,33],[9.00,9],[18.00,18],
  [0.99,1],[0.01,0],[0.5,0],[0.51,0.51],[100.95,101],[101,101],
];
let bad=0;
for (const [inp,exp] of cases){
  const got=roundCardAmount(inp);
  const ok=Math.abs(got-exp)<1e-9;
  if(!ok)bad++;
  console.log((ok?'  ok  ':'FAIL  ')+String(inp).padEnd(8)+'-> '+String(got).padEnd(8)+'(expect '+exp+')');
}
console.log(bad===0?'\nALL PASS':'\n'+bad+' FAILED');
