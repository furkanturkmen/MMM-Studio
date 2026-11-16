/* Small fetch helpers shared by the providers. */
async function get (url, { headers = {}, timeout = 10000, as = "json" } = {}) {
	const res = await fetch(url, { headers: { "User-Agent": "MMM-Studio", ...headers }, signal: AbortSignal.timeout(timeout) });
	if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
	return as === "text" ? res.text() : res.json();
}

module.exports = { get };
