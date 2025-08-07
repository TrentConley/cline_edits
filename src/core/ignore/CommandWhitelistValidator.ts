import { AutoApprovalSettings } from "../../shared/AutoApprovalSettings"

export class CommandWhitelistValidator {
	private autoApprovalSettings: AutoApprovalSettings

	constructor(autoApprovalSettings: AutoApprovalSettings) {
		this.autoApprovalSettings = autoApprovalSettings
	}

	/**
	 * Check if a command is in the whitelist and should be automatically approved
	 * @param command - The full command string to validate
	 * @returns true if the command is whitelisted, false otherwise
	 */
	isCommandWhitelisted(command: string): boolean {
		if (!this.autoApprovalSettings.whitelistedCommands?.length) {
			return false
		}

		// Split command into parts and get the base command
		const parts = command.trim().split(/\s+/)
		if (parts.length === 0) {
			return false
		}

		const baseCommand = parts[0].toLowerCase()

		// Check if the base command is in the whitelist
		return this.autoApprovalSettings.whitelistedCommands.some(
			(whitelistedCmd) => whitelistedCmd.toLowerCase() === baseCommand,
		)
	}

	/**
	 * Update the auto approval settings (used when settings change)
	 * @param newSettings - Updated auto approval settings
	 */
	updateSettings(newSettings: AutoApprovalSettings) {
		this.autoApprovalSettings = newSettings
	}

	/**
	 * Get the current whitelist
	 * @returns Array of whitelisted commands
	 */
	getWhitelist(): string[] {
		return this.autoApprovalSettings.whitelistedCommands || []
	}

	/**
	 * Check if whitelist feature is enabled (has at least one command)
	 * @returns true if whitelist has commands, false otherwise
	 */
	isWhitelistEnabled(): boolean {
		return (this.autoApprovalSettings.whitelistedCommands?.length || 0) > 0
	}
}
