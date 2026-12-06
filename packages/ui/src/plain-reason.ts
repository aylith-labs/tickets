/** The daemon's reasons a project is unavailable are stored in its config; readers get them in plain words. */
const PLAIN: Record<string, string> = {
	'store folder not found': "its tickets folder isn't there any more",
	'repository moved or missing': 'its project folder was moved or deleted',
	'repository moved or deleted': 'its project folder was moved or deleted',
};

export const plainReason = (reason: string): string => PLAIN[reason] ?? reason;

/** "Can't find this project's tickets: its project folder was moved or deleted". */
export const missingText = (reason: string): string => `Can't find this project's tickets: ${plainReason(reason)}`;
