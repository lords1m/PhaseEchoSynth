// Writes the example melodies as Standard MIDI Files (format 1). Run: npm run midi
// Notation: note:length in beats, "-" is a rest, "|" is only for reading. Velocity: "!" loud, "." soft at the end.
import fs from 'node:fs';
const N={C:0,D:2,E:4,F:5,G:7,A:9,B:11},num=s=>{const m=/^([A-G])([#b]?)(-?\d)$/.exec(s);if(!m)throw Error('note '+s);return N[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)+12*(+m[3]+1)};
const part=t=>{const o=[];let at=0;for(let x of t.trim().split(/\s+/)){if(x==='|')continue;const v=x.endsWith('!')?112:x.endsWith('.')?56:84;x=x.replace(/[!.]$/,'');const[n,l]=x.split(':'),d=l.includes('/')?l.split('/').reduce((a,b)=>a/b):+l;if(n!=='-')for(const q of n.split('+'))o.push({at,d,n:num(q),v});at+=d}return{o,len:at}};
const vl=n=>{const b=[n&127];while(n>>=7)b.unshift(n&127|128);return b},T=480;
const trk=ev=>{ev.sort((a,b)=>a.t-b.t||a.o-b.o);let t=0;const b=[];for(const e of ev){b.push(...vl(e.t-t),...e.b);t=e.t}return[77,84,114,107,b.length>>>24,b.length>>16&255,b.length>>8&255,b.length&255,...b]};
function file(name,title,bpm,num4,parts){const P=parts.map(part),len=P[0].len;for(const p of P)if(Math.abs(p.len-len)>1e-6)throw Error(`${title}: length ${p.len} is not ${len}`);const us=Math.round(6e7/bpm),end=Math.round(len*T),tx=[...Buffer.from(title)];
  const tr=[trk([{t:0,o:0,b:[255,3,tx.length,...tx]},{t:0,o:1,b:[255,88,4,num4,2,24,8]},{t:0,o:2,b:[255,81,3,us>>16,us>>8&255,us&255]},{t:end,o:9,b:[255,47,0]}]),...P.map((p,c)=>trk([...p.o.flatMap(n=>[{t:Math.round(n.at*T),o:2,b:[144|c,n.n,n.v]},{t:Math.round((n.at+n.d)*T)-6,o:1,b:[128|c,n.n,0]}]),{t:end,o:9,b:[255,47,0]}]))];
  fs.writeFileSync(`midi/${name}.mid`,Buffer.from([77,84,104,100,0,0,0,6,0,1,0,tr.length,T>>8,T&255,...tr.flat()]));console.log(name,len+' beats',P.reduce((a,p)=>a+p.o.length,0)+' notes')}

// J. S. Bach, Prelude in C major, BWV 846 (1722), bars 1 to 8
const bach=['C4 E4 G4 C5 E5','C4 D4 A4 D5 F5','B3 D4 G4 D5 F5','C4 E4 G4 C5 E5','C4 E4 A4 E5 A5','C4 D4 F#4 A4 D5','B3 D4 G4 D5 G5','B3 C4 E4 G4 C5'].map(x=>x.split(' '));
file('bach-prelude-c','Bach: Prelude in C',66,4,[bach.map(([,,a,b,c])=>`-:.5 ${a}:.25 ${b}:.25 ${c}:.25! ${a}:.25 ${b}:.25 ${c}:.25 `.repeat(2)).join('| '),bach.map(([a])=>`${a}:2 ${a}:2`).join(' | '),bach.map(([,b])=>`-:.25 ${b}:1.75 -:.25 ${b}:1.75`).join(' | ')]);
// L. van Beethoven, theme of the Ninth Symphony (1824)
const A='E4:1 E4:1 F4:1 G4:1 | G4:1 F4:1 E4:1 D4:1 | C4:1 C4:1 D4:1 E4:1 | ',B='D4:1 D4:1 E4:1 C4:1 | D4:1 E4:.5 F4:.5 E4:1 C4:1 | D4:1 E4:.5 F4:.5 E4:1 D4:1 | C4:1 D4:1 G3:2 | ';
const Ab='C3:4 | G2:4 | A2:2 G2:2 | ';
file('beethoven-ode-to-joy','Beethoven: Ode to Joy',112,4,[A+'E4:1.5 D4:.5 D4:2 | '+A+'D4:1.5 C4:.5 C4:2 | '+B+A+'D4:1.5 C4:.5 C4:2',Ab+'G2:4 | '+Ab+'G2:2 C3:2 | '+'G2:4 | G2:4 | G2:4 | A2:2 G2:2 | '+Ab+'G2:2 C3:2']);
// Traditional, 16th century. One beat = a quarter note, 6/8 bar = 3 beats
file('greensleeves','Greensleeves (traditional)',96,3,['-:2.5 A4:.5 | C5:1 D5:.5 E5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:1 A4:.5 A4:.75 G#4:.25 A4:.5 | B4:1 G#4:.5 E4:1 A4:.5 | C5:1 D5:.5 E5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:.75 B4:.25 A4:.5 G#4:.75 F#4:.25 G#4:.5 | A4:3 | G5:1.5! G5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:1 A4:.5 A4:.75 G#4:.25 A4:.5 | B4:1 G#4:.5 E4:1.5 | G5:1.5! G5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:.75 B4:.25 A4:.5 G#4:.75 F#4:.25 G#4:.5 | A4:3',
 '-:3 | A2:1.5 C3:1.5 | G2:1.5 G2:1.5 | A2:1.5 A2:1.5 | E2:1.5 E3:1.5 | A2:1.5 C3:1.5 | G2:1.5 G2:1.5 | A2:1.5 E2:1.5 | A2:3 | C3:1.5 C3:1.5 | G2:1.5 G2:1.5 | A2:1.5 A2:1.5 | E2:1.5 E3:1.5 | C3:1.5 C3:1.5 | G2:1.5 G2:1.5 | A2:1.5 E2:1.5 | A2:3']);
// Original examples for this synthesizer
const arp=c=>{const[a,b,d,e,f]=c.split(' ');return`${a}:.5! ${b}:.25. ${d}:.25 ${e}:.5 ${f}:.25! ${e}:.25. ${d}:.5 ${b}:.5. ${e}:.5 ${d}:.5.`};
file('night-arpeggio','Night arpeggio',108,4,[['A3 E4 A4 C5 E5','F3 C4 F4 A4 C5','C4 G4 C5 E5 G5','G3 D4 G4 B4 D5','A3 E4 A4 C5 E5','F3 C4 F4 A4 C5','D4 A4 D5 F5 A5','E4 B4 E5 G#5 B5'].map(arp).join(' | '),'A2:4 | F2:4 | C3:4 | G2:4 | A2:4 | F2:4 | D3:4 | E3:4']);
const lo=(a,b)=>`${a}:.25! -:.25 ${a}:.25. ${a}:.25 -:.25 ${b}:.25! -:.25 ${a}:.25 ${a}:.25! -:.25 ${a}:.25. ${b}:.25 -:.25 ${a}:.25 ${b}:.25. ${a}:.25`;
file('low-pulse','Low pulse',124,4,['A4:.5 -:1 C5:.25! A4:.25. -:1.5 D5:.5 | -:.5 C5:.5 -:1 A4:.5! -:1 G4:.5. | F4:.5 -:1 A4:.25! F4:.25. -:1.5 C5:.5 | -:.5 A4:.5 -:1 G4:.5! -:.5 E4:.5 -:.5',[lo('D2','F2'),lo('D2','F2'),lo('Bb1','D2'),lo('C2','E2')].join(' | ')]);
