import { VirCLIError, VirNotFoundError, VirTimeoutError } from "../vir-client";

/** What went wrong, in words a user can act on. Never guesses at the daemon. */
export function describeVirError(err: unknown): string {
	if (err instanceof VirNotFoundError) return "The vir CLI wasn't found. Set its path in settings.";
	if (err instanceof VirTimeoutError) return "vir took too long to answer";
	if (err instanceof VirCLIError) {
		if (`${err.message}\n${err.stderr}`.includes("NODE_MODULE_VERSION")) {
			return "vir was installed with a different Node version. Click Detect in settings, or reinstall @djolex999/vir-cli.";
		}
		if (err.message.startsWith("vir exited with code")) {
			const last = err.stderr.trim().split("\n").pop()?.trim();
			return last ? `${err.message}: ${last}` : err.message;
		}
	}
	return err instanceof Error ? err.message : String(err);
}
