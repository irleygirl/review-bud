# Review bud

[Review bud](https://irleygirl.github.io/review-bud/) is a tool for content designers. You outline areas of a screen, assess each one against your standards, and export the results. It's built on a content quality system published on Button: [Own your metrics: establish a content quality system](https://www.buttonevents.com/blog/own-your-metrics-establish-a-content-quality-system).

## Why it exists

Showcase content design expertise with less manual work. Product teams and AI tools need concrete examples to act on CD best practices. **Review bud** makes those examples quick to capture in a consistent structure.

Use the results to:
- Flag product issues
- Capture golden examples for your content system
- Show your thinking in a portfolio

## How it works

1. **Add screens.** Drop screenshots or choose files. Rename screens if you want to.
2. **Outline focus areas.** Drag or select a shape. Resize and delete as needed.
3. **Assess quality.** Pick a quality level, describe the issue, add your CD reco, and tag standards.
4. **Check summary.** The review summary and each screen card update as you go.
5. **Export.** **Share > Copy for Google Docs** copies formatted text and annotated screenshots, grouped by standard. **Share > Export data** saves structured data for other tools.

### Quality levels
Based on user impact:
- Can people use the product?
- How easy is it to use the product?

_Several violations stacked in one area usually make user impact more severe_

From best to worst: 
- World-class
- Great
- Good
- Good enough
- Below standards
- Blocker

### Summary tiers

| Tier | Levels | Color |
| --- | --- | --- |
| Needs action | Blocker, below standards | Red |
| More improvements | Good enough, good | Yellow |
| Positive examples | Great, world-class | Green |

The review summary shows the lowest tier that has any areas. Screen cards show a count for each tier. The Google Docs export lists tiers in the same order under each standard.

### Reorder screens

Drag a screen card in the left list to move it. A teal line shows where it will land. With the keyboard, select a card and press **Alt** with the up or down arrow key. The order is saved with the project and used in exports.

### Customize: standards and area fields

Click **Customize** to set up Review bud for your team.

**Standards.** Paste your standards, one per line, or click **Import files** to load one or more Markdown (`.md`) or text files. A short ID at the start of a line is optional but helps tools cite standards precisely. Lines starting with `#` name a group:

```
# Clear
CL-01 Use common words, and avoid jargon
CL-02 Start sentences with the user's goal
# Useful
US-01 Give people the next step
```

Import is built for standards that live in Markdown:

- You can import several files at once, such as one file per section. Files load in name order.
- A file without a `#` heading becomes a group named after the file, so `clear.md` becomes the group "Clear".
- If a file uses IDs, only lines and headings that start with an ID become standards. Explanations, do and don't examples and other text in the file are skipped. List bullets and bold are ignored.

Click **Export file** to save the list as `review-bud-standards.md`, so a team can share one file and everyone imports it.

**Area fields.** Each area has three text boxes, **Issue**, **CD reco** and **Impact** by default. CD reco holds the exact new copy. Under it, check **Remove text** if the text should go, or **Layout or architecture change** if the fix isn't a copy change, then describe the change in CD reco. You can rename the boxes and change the hint shown inside each one. Exports use your labels.

The data export has the keys `issue`, `cdReco` and `impact`. Project files from earlier versions open with their Note text in Issue.

Standards and field labels are saved in your browser and inside each project file, so a review always keeps the setup it was scored with.

**What stays fixed.** The six quality levels and the three summary tiers come from the [content quality system](https://www.buttonevents.com/blog/own-your-metrics-establish-a-content-quality-system) Review bud is built on, so they can't be renamed in the app. To change colors or fonts, edit `styles.css`.

## Your data stays with you

- Review bud is a static web page. There is no server, no account, no analytics, and no third-party scripts. Fonts are bundled, so the page makes no requests to other sites.
- Your work autosaves in your browser. **Project > Save project** (or ⌘ S / Ctrl S) downloads a project file, with screenshots included, and **Open** loads it back.
- Nothing you add is uploaded anywhere, even when you use the public link.

If you review confidential screens, keep your project files in a folder outside any public repository.

## Run it

- **Online:** open the GitHub Pages link for this repository.
- **On your computer:** download the repository and open `index.html` in a browser. No install or build step is needed.

Click **Try the demo** to load sample screens. The demo screens are mockups made for this project, loosely based on the open-source [Informed Voting Guide](https://github.com/irleygirl/informed-voting).

## Credits

- The sample standards are adapted from [Material's communication guidance](https://codelabs.developers.google.com/codelabs/material-communication-guidance), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Fonts: [Italiana](https://fonts.google.com/specimen/Italiana) and [Mulish](https://fonts.google.com/specimen/Mulish), both under the SIL Open Font License. License files are in `fonts/`.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `styles.css` | Styles |
| `app.js` | All the behavior |
| `demo.js` | Demo screens and a sample standards list |
| `fonts/` | Bundled fonts and their licenses |

## License

MIT. See [LICENSE](LICENSE).
