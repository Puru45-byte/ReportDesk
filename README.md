# ReportDesk

A website where students build a formatted college project report in six steps and download it as Word or PDF.

## Run it
1. In VS Code choose **File > Open Folder** and select this `reportdesk` folder.
2. Install the **Live Server** extension (VS Code will suggest it), then right-click `index.html` and choose **Open with Live Server**.
   Or just double-click `index.html`. No internet or install is needed, everything is in this folder.
   Optional: with Node.js installed, run `npm start`.

## Folder
- `index.html` : the page markup
- `css/style.css` : all styling (colours are the variables at the top)
- `css/fonts.css` : local fonts
- `js/app.js` : the whole app (steps, prompts, pagination, Word and PDF export)
- `vendor/` : JSZip, jsPDF, html2canvas (used for the downloads)
- `fonts/` : Manrope and Instrument Serif

## Notes
- Nothing is saved. Refreshing the page clears the report.
- There is no backend yet (no login, payments or saved reports).
