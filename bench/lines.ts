// An edit renumbers the lines after it. Truth and grep sites are taken from the unmutated program, so they are moved the same way.

export function lineShifter(path: string, oldText: string, newText: string): (site: string) => string | undefined {
  const oldL = oldText.split('\n');
  const newL = newText.split('\n');
  let pre = 0;
  while (pre < oldL.length && pre < newL.length && oldL[pre] === newL[pre]) pre++;
  let suf = 0;
  while (suf < oldL.length - pre && suf < newL.length - pre && oldL[oldL.length - 1 - suf] === newL[newL.length - 1 - suf]) suf++;
  return (k) => {
    const i = k.lastIndexOf(':');
    const f = k.slice(0, i);
    const l = Number(k.slice(i + 1));
    if (f !== path || l <= pre) return k; // other files and lines before the edit keep their number
    if (l > oldL.length - suf) return `${f}:${l - (oldL.length - newL.length)}`; // after the edit: moved
    return undefined; // inside the edit: gone
  };
}
