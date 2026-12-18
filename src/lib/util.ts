export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const PALETTE = ['#e03e3e', '#d9730d', '#dfab01', '#0f7b6c', '#0b6e99', '#6940a5', '#ad1a72', '#64473a', '#787774'];
export const pickColor = (i: number) => PALETTE[i % PALETTE.length];

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
