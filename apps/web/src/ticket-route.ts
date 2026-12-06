export function readTicketRoute(search: string): { id?: string; error?: string } {
	const ids = new URLSearchParams(search).getAll('ticket');
	if (!ids.length) return {};
	// `0012` inside a project; `<project>/0012` on All projects.
	if (ids.length !== 1 || !/^(?:[^/]{1,128}\/)?\d{1,16}$/.test(ids[0] ?? '')) return { error: 'Invalid ticket URL' };
	return { id: ids[0] };
}
