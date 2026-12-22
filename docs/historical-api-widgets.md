# Historical API widget readings

Recording is optional and available to the owner on a box with a compatible Core and restore service. Open **Settings → API widgets**, edit a saved widget, and expand **Recording and history**. Choose up to four supported static numeric fields and a measurement type, then start recording. Use **Measurement** for values that can rise or fall, such as a temperature, count of photos, or sync progress. Use **Counter reading** for a cumulative byte or energy count. Counter charts show the latest observed reading as a step line.

The box records while the browser is closed, even when a widget has been hidden or placed on an app. The recording interval is at least the existing recipe refresh, from one to sixty minutes. Set one or seven days of retention. An interval of five minutes is recommended where it suits the source. Background reads can wake a disk. Pause recording to keep the retained values without taking new measurements. Delete recordings to stop recording and remove the series.

Select **Historical readings** to choose 1 hour, 24 hours or 7 days, the series to show and optionally one primary series for the small trend. These choices follow your account. The same choice is used on the desktop and phone. On the integration branch for UI #481, for small app tiles the history is in the readings dialog. For wide/large tiles, the sparkline is displayed when the matching reading is visible and there is space. Values are still available in settings if the tile is hidden. Missing observations show breaks. The last observation has its own timestamp, and the sample average is calculated by the server.

Example measurements
- Immich asset counts or storage usage as measurements.
- Syncthing completion percentage as a measurement and cumulative received bytes as a counter reading.
- MySpeed's download, upload and latency are numeric measurements. MySpeed holds the individual speed tests, so prefer its original history when you need the exact test timestamps. A locally recorded snapshot is a separate observation of the last test.

Historical values are stored separately from account preferences. The local history is excluded from box backup. A restore requires a new recording opt-in. The UI stores its view under the existing account custom configuration key widget_charts_v1, without writing widgets_config or desktop for chart changes. No chart library is loaded until a chart is opened. History requests follow existing card updates and explicit user actions, and do not have their own poller.

See [offline design study](historical-widget-prototype.html) for the synthetic interactive comparison of the planned designs. The HTML is a design document that does not access a box.

## Synthetic previews

The preview mounts the chart, history panel and sparkline in a test card shell.

![Desktop](screenshots/aurora-1120.png)

![Phone](screenshots/daylight-390.png)
