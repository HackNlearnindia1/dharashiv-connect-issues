# Dharashiv Connect Issues

The public GitHub Pages root serves the three-language ticket form. The Apps Script web app accepts ticket submissions and acknowledges the real ticket ID only after writing to the existing Google Sheet. The administrator dashboard supports ticket-ID search, status filtering, and status and resolution updates and links to the private Sheet.

## Release

1. Open the restricted ticket spreadsheet and its bound Apps Script project. Install the files in `apps-script/` and set Script Properties `TICKET_SHEET_ID`, `ATTACHMENTS_FOLDER_ID` (restricted Drive folder), and `ADMIN_EMAILS` (comma-separated Google account emails). Keep edit access to the spreadsheet, its bound script, and folder limited to trusted staff.
2. Update the existing public intake deployment to a new version or deploy a new public intake version, executing as the authorized owner. Use its /exec URL for `SCRIPT_URL` in `index.html`. Deploy an administrator version requiring Google sign-in and running as the accessing user, and set that deployment's /exec URL as `ADMIN_URL` in `admin.html`. An admin can also open the dashboard from the sheet's Dharashiv Tickets menu. Verify the allowed admin accounts can access the private spreadsheet. No shared admin password is needed.
3. Verify anonymous form submission with a synthetic test ticket. Check that the same ID appears in the Sheet and dashboard. Verify that public tracking returns only the status and that a legacy DC-102-style ID can also be tracked, verify status changes and a restricted Drive attachment, and check that a signed-out or unlisted user cannot access the dashboard or its data. Check ticket creation using a browser on the published Pages origin.
4. Publish the configured Pages source once the new Apps Script deployments are working. Disable superseded Apps Script deployments where applicable and rotate the old exposed admin password anywhere it was used. Remove or label the synthetic test record after verification according to the owner's instructions.

The existing Sheet1 header order must match Code.gs. New File Data cells contain restricted Drive file links. No real credentials, personal email addresses, or sheet/folder identifiers belong in the repository.
