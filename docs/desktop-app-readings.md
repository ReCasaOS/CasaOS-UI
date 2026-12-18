# API widgets on Desktop and Phone

Assign a widget to a Compose project in New Dashboard. On Desktop, place that app on the top level. Select the reading to open the full list, or select the three dots to edit the tile. The app icon keeps its launch, menu and drag actions.

## Defaults and exceptions

Desktop defaults are available in the desktop menu and from a tile editor. Wide and Large tiles use the Overhang layout. The defaults are Wide and Summary. Each app can inherit or override size and display independently. The bulk reset clears both overrides and retains field choices.

The account's desktop layout keeps these preferences under readingTiles. The dashboard owns assignment and visibility in widgets_config. Desktop does not change the dashboard's choice when a tile shrinks or moves into a folder. An absent top-level icon leaves the card or chip separate on PC. Phone has no standalone widget column.

## Display limits

- Wide shows up to three lines in Rows mode. Large shows up to eight. Use the details dialog to see all readings and status.
- The API supplies labels without stable row IDs. Selection uses widget name and unique row label. Repeated labels cannot be selected individually. Check the selection after a recipe change. A missing reference restores API order for display.
- Large tiles occupy two columns and two rows. Wide tiles take two columns. The PC grid tries smaller sizes when space is tight. This does not overwrite the preferred size. Phone uses a separate four-column layout.
- Desktop settings travel with the account. Older clients that rewrite the desktop layout may drop fields they do not recognize.
