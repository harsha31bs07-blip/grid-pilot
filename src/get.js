// Every file of the page comes through here: one lost request on a phone in a train must not stop it.
const WAITS = [250, 900, 2500]; // milliseconds before the next try
/** how: 'json', 'arrayBuffer', 'blob' or nothing for the answer itself. Asks again when the network fails, not when the file does not exist. */
export async function get(url, how) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw Object.assign(new Error(`${url}: ${r.status}`), { final: r.status < 500 && r.status !== 429 });
      return how ? await r[how]() : r;
    } catch (e) {
      if (e.final || e instanceof SyntaxError || i >= WAITS.length) throw e;
      await new Promise((go) => setTimeout(go, WAITS[i]));
    }
  }
}
