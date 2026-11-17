/* Small fetch helpers shared by the source types. Errors name the host only, never the full URL (it may hold a token). */
async function get (url, { headers = {}, timeout = 10000, as = "json", method = "GET", body } = {}) {
	const res = await fetch(url, { method, body, headers: { "User-Agent": "MMM-Studio", ...headers }, signal: AbortSignal.timeout(timeout) });
	if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
	if (as === "response") return res;
	return as === "text" ? res.text() : res.json();
}

module.exports = { get };
