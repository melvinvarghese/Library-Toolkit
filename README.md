# Library Toolkit

Free, practical browser-based utilities for librarians, library assistants and library students.

## Goals
- Free to use, no account required
- Privacy-first local processing wherever possible
- Print-ready outputs with configurable dimensions
- Useful to librarians worldwide, including small school and college libraries

## Categories
- Barcode tools: continuous, custom, CSV, member and ISBN workflows
- Label tools: spine, four-line, book, shelf and custom labels
- Library utilities: accession registers, purchase lists, stock verification and calculators
- Data utilities: CSV viewing, cleaning, mapping, formatting and PDF export

The responsive homepage and tool directory list 31 utilities, all available. The latest additions include library ownership stamps, new-arrivals posters, due-date slips, barcode sheets, CSV-based labels and data cleanup tools.

## Development
Requires Node.js 20+ and npm.
```bash
npm install
npm run dev
npm run build
npm test
```

## GitHub Pages
Production runs at https://librarytools.melvinvarghese.in/ and the build expects to be served from the domain root.
Enable Settings → Pages → Build and deployment → Source: GitHub Actions.
Set the Pages custom domain to `librarytools.melvinvarghese.in` and enable HTTPS.

## Privacy
The project is designed to process uploaded records locally in the browser. Do not add server uploads or third-party processing without documenting it and obtaining user consent.

## License
No open-source reuse license has been selected. See LICENSE.
