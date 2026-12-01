'use strict';

// QR Model 2, version 5-L, byte mode. Marker links fit in its 106-byte payload.
const MarkerQR = (() => {
  const size = 37;
  const dataBytes = 108;
  const eccBytes = 26;

  function multiply(x, y) {
    let result = 0;
    for (let bit = 7; bit >= 0; bit--) {
      result = (result << 1) ^ ((result >>> 7) * 0x11d);
      result ^= ((y >>> bit) & 1) * x;
    }
    return result;
  }

  function correction(data) {
    const divisor = new Uint8Array(eccBytes);
    divisor[eccBytes - 1] = 1;
    let root = 1;
    for (let i = 0; i < eccBytes; i++) {
      for (let j = 0; j < eccBytes; j++) divisor[j] = multiply(divisor[j],root) ^ (divisor[j+1] || 0);
      root = multiply(root,2);
    }
    const remainder = new Uint8Array(eccBytes);
    for (const byte of data) {
      const factor = byte ^ remainder[0];
      remainder.copyWithin(0,1);
      remainder[eccBytes - 1] = 0;
      for (let j = 0; j < eccBytes; j++) remainder[j] ^= multiply(divisor[j],factor);
    }
    return remainder;
  }

  function encode(text) {
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > 106) throw new RangeError('The marker link is too long to encode.');
    const bits = [];
    const append = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
    append(4,4);
    append(bytes.length,8);
    for (const byte of bytes) append(byte,8);
    append(0,Math.min(4,dataBytes * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i,i+8).reduce((value,bit) => (value << 1) | bit,0));
    while (data.length < dataBytes) data.push((data.length - bits.length / 8) % 2 === 0 ? 0xec : 0x11);
    const codewords = [...data,...correction(data)];

    const grid = Array.from({length:size},() => Array(size).fill(null));
    const set = (x,y,value) => { if (x>=0 && x<size && y>=0 && y<size) grid[y][x] = Number(value); };
    for (let i = 0; i < size; i++) {
      set(6,i,i % 2 === 0);
      set(i,6,i % 2 === 0);
    }
    for (const [cx,cy] of [[3,3],[size-4,3],[3,size-4]]) {
      for (let dy=-4; dy<=4; dy++) for (let dx=-4; dx<=4; dx++) {
        const distance = Math.max(Math.abs(dx),Math.abs(dy));
        set(cx+dx,cy+dy,distance !== 2 && distance !== 4);
      }
    }
    for (let dy=-2; dy<=2; dy++) for (let dx=-2; dx<=2; dx++) set(30+dx,30+dy,Math.max(Math.abs(dx),Math.abs(dy)) !== 1);
    const format = 0x77c4;
    const formatBit = i => (format >>> i) & 1;
    for (let i=0; i<=5; i++) set(8,i,formatBit(i));
    set(8,7,formatBit(6)); set(8,8,formatBit(7)); set(7,8,formatBit(8));
    for (let i=9; i<15; i++) set(14-i,8,formatBit(i));
    for (let i=0; i<8; i++) set(size-1-i,8,formatBit(i));
    for (let i=8; i<15; i++) set(8,size-15+i,formatBit(i));
    set(8,size-8,true);

    let bit = 0;
    for (let right=size-1; right>=1; right-=2) {
      if (right===6) right=5;
      const up = ((right+1)&2)===0;
      for (let row=0; row<size; row++) for (let col=0; col<2; col++) {
        const x=right-col, y=up ? size-1-row : row;
        if (grid[y][x] !== null) continue;
        const payload = ((codewords[bit >>> 3] ?? 0) >>> (7 - bit % 8)) & 1;
        set(x,y,payload ^ Number((x+y)%2 === 0));
        bit++;
      }
    }
    return grid;
  }

  function draw(canvas, text) {
    const grid = encode(text);
    const unit = 6;
    canvas.width = canvas.height = (size + 8) * unit;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.fillStyle = '#111';
    grid.forEach((row,y) => row.forEach((dark,x) => { if (dark) context.fillRect((x+4)*unit,(y+4)*unit,unit,unit); }));
  }
  return { encode, draw };
})();

if (typeof module !== 'undefined') module.exports = MarkerQR;
