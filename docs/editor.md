# Card editor storage

Cards remain Markdown files. No editor database, block identifiers or proprietary document payload is required to recover their content. Editing ordinary Markdown may normalize its whitespace; opening it does not write changes.

Text color and highlighting use inline HTML:

```html
A <span style="color: #ca533f; background-color: #fff0ad">colored thought</span>.
```

By default, new images are copied to `_assets/` beside the note, with a readable name and a collision-resistant suffix. Insertion writes a relative HTML reference inside a readable layout wrapper:

```html
<div data-better-edit-image="filled" style="width: 100%; margin-left: auto; margin-right: auto">
  <img src="_assets/diagram-41a8fb2c.png" alt="Control diagram" style="width: 100%; height: auto">
</div>
```

Existing Markdown images remain Markdown until an image-specific change needs HTML attributes. Resizing stores width and keeps the original asset. Descriptions use `alt`; captions use readable paragraph text inside the HTML image wrapper. Imports accept PNG, JPEG, GIF, WebP, AVIF and SVG, up to 25 MB each. Undoing insertion or removing an image removes the note reference, retaining the asset for recovery and other references. No automatic asset deletion occurs.

General HTML blocks and inline fragments retain their source through unrelated edits. Use their Edit HTML button for source changes. The preview suppresses scripts, embedded browsing contexts, forms and remote resource loads; source is preserved. This is document markup support, not JavaScript execution. Unrecognized Markdown extensions such as footnotes and wiki embeds still use the existing protected preview. Inline and block math are editable KaTeX nodes.

Block dragging changes Markdown order and indentation. A list item includes its entire subtree; the title is reserved. Valid moves and source edits use the existing revision checks, save flow and undo history. Schema and frontmatter are unaffected.

There is no bulk migration. Existing files remain usable externally, and unknown HTML is preserved instead of converted into a limited rich-text schema. Test coverage includes nested item moves, color/image save-and-reopen, custom HTML retention, import path validation, and the existing blank-line and editor-lifecycle regressions.

## Better Edit migration

The Better Edit migration now includes standalone images, non-destructive crops, image rows and placeholders, contextual block editing, selection styling, configurable slash commands, and Unicode symbol/emoji insertion. These use the current editor and file-saving pipeline rather than importing Obsidian's CodeMirror integration. There is no bulk conversion of existing notes.

Row-to-row merging and exporting a crop as a new file were not supported by the reference plugin and remain outside this migration. Copying the visible crop is available. Obsidian-specific executable command IDs are replaced with the app's own supported commands. Math and wiki links are editable in the visual editor. Footnotes and wiki embeds retain the protected preview; Source mode permits editing their Markdown.

## Contextual tools and source mode

Card pages and card popups offer **Source mode** in their More menu. It edits the entire Markdown file, including YAML frontmatter, title and raw HTML, through the same draft, revision checks and undo/save pipeline. Invalid YAML and card identity changes are rejected without discarding the draft. A page remembers its source-mode choice with its workspace view preferences; popup state is local to that popup. Switching modes alone never writes a card.

The block grip opens Copy blocks, Duplicate, Delete, Turn into, and move/indent actions. On the second of two adjacent paragraphs or lists, choose **Merge with previous**. For a list, use its first item. Two paragraphs join with a space. A paragraph joined to a list becomes an item, and a checklist keeps its checkmarks. Option-click Add to insert above. Dragging a text selection moves all intersecting blocks together, retaining their order. List-item moves carry their descendants once, even when the selection includes child text. Moving horizontally while dragging selects the nesting depth; dropping into one's own descendants is rejected. Text selections expose bold, italic, strike, inline code, links, text color and highlighting. Block conversions are in the block menu.

Type `/` on a fresh paragraph to search commands with the shared bilingual fuzzy engine, use arrows to choose, Enter to insert, and Escape to dismiss. **Settings → Slash commands** controls command availability/order and Markdown/HTML templates. `{{cursor}}` marks the insertion point. Application commands can open workspace search or save a checkpoint. Symbols and emoji are available in the block menu, slash menu, or Ctrl+Shift+Space; these insert normal Unicode characters.

Whiteboard cards hide tags and expose an Open in popup button beside Collapse. Click bottom empty space to append or focus the final empty paragraph. Block grips share one fixed gutter at every list depth and have transparent buttons; whiteboard cards never show the Add button. Grips scale their size and gutter spacing with the live whiteboard zoom, including below 65%. Floating editor controls track every canvas transform, including pan and zoom inertia.

## Image controls and layouts

Image captions wrap with the same spacing in preview and edit mode, so activating a card does not change its height. Images have a hover toolbar for alignment, caption, crop, replacement and More. Under 280 screen pixels, the toolbar shows More only. The selection ring follows the visible image or crop and excludes its caption. Clicking beside an image clears its selection. The resize pill sits inside its right edge; toolbar buttons are transparent on a shared readable surface. Captions edit directly below the image; hiding a caption retains its text. Replacement keeps width, alignment and caption, resetting the crop for the new image. Copy image produces PNG pixels of the visible crop, including transparent circular corners; Copy original image and Copy HTML are separate actions. Animated sources copy their first decoded frame.

Paste, file drop, Upload, and image placeholders all use the same local asset importer. Linking an HTTP(S) image downloads a local copy; linking a local path reuses the asset. Settings → Files and folders configures the attachment folder and whether it is beside each card or at the workspace root. Settings → Editor → Card configures image width and alignment. Writes use relative paths and never overwrite existing assets. Missing imported Obsidian images can be resolved with **Find image file**: explicit relative paths take precedence, then workspace-relative paths, then exact filename matches. Multiple filename matches require a choice.

Drop anywhere within an image block to join its row, including gaps and trailing space. The shared insertion placeholder and reorder animation preview the result before saving. Drag within a row to reorder, between rows to transfer, or to a block boundary to extract. A vertical hover toolbox beside the row offers Add image, start/center/space-between justification and More; short rows on the whiteboard collapse it to More, while popup and page editors keep the direct controls visible. Additional row controls include gap, alignment, wrapping, copy HTML, duplicate and removal. Image drag previews preserve their own crop outline and hide editing controls during the drag. The existing inline-CSS `data-better-edit-image` / `data-better-edit-image-row` formats remain the storage contract, including older one-wrapper crops. Crop geometry and Unicode symbol data are adapted from Better Edit; editor behavior uses the app's existing React/pointer controls.

Paragraphs keep their ordinary Markdown blank-line separators. CSS controls visible spacing. Adjacent sibling blocks have one centered insertion line in their shared gap; before/after approaches do not create separate choices. Drops do not insert empty paragraphs. The same insertion line works across cards and for images dragged from a whiteboard. Moving right under a list item indents the line and nests the drop. A transfer checks the receiving revision and visible block structure before removing anything from the source. The title and annotation footer stay outside the insertion targets.

### Card and whiteboard mentions

Type `@` after a space or at the start of a line to search cards and whiteboards. The caret menu uses the shared bilingual prefix/fuzzy search service: arrows choose a result, Enter inserts it, and Escape keeps the typed text. The current card is excluded so autosaved mention text cannot hide the Create action. If nothing matches, Create saves a new Markdown card in the configured Slipbox and inserts its link without leaving the editor.

New mentions are ordinary relative Markdown links, such as `[Motor control](../Slipbox/Motor%20control.md)` or `[Research](../Research/Research.whiteboard)`. A card mention opens the reusable popup; a board mention opens its canvas. Existing `card:` links retain their ordinary navigation behavior.

Imported Obsidian `[[Card]]`, `[[folder/Card]]` and `[[Card|label]]` links render and remain editable without conversion to Markdown links. Ambiguous wiki names open a compact choice menu instead of choosing a file silently. Fragments are retained; heading/block scrolling and `![[...]]` embeds are not implemented yet. Portable and unambiguous wiki links participate in backlinks and follow app-driven renames and moves. External file renames cannot be tracked reliably.

## October editor update

Source mode now edits the entire Markdown file, including the exact YAML header. It preserves comments and unknown metadata. Saves validate YAML and retain the card's identity; changing or removing an existing `card-id` is rejected so references remain valid. Invalid or conflicting source drafts remain available to copy or correct.

Inline `$…$` and block `$$…$$` equations render with KaTeX and retain their ordinary Markdown syntax. Type an inline equation or choose Equation from Add block, then click it to edit LaTeX in a compact panel anchored to the equation. Select text and choose Inline equation (Σ) in the floating formatting toolbar to convert it. Both inline and block equations preview the draft in place. Changes autosave as you type. Done, Enter, Escape and clicking outside close the editor. Shift+Enter adds a source line. Use Undo to revert changes. Untrusted LaTeX cannot load links/resources through trusted commands. Opening math no longer blocks the entire visual editor.

Home/End move to the start/end of the displayed line; Shift extends the selection. Command+Home/End moves to card boundaries. Tab/Shift+Tab indents only the current or explicitly selected list/task lines. Unselected children retain their existing depth where the list hierarchy permits it. A first sibling cannot indent without a preceding item to nest under. The caret remains in its original text. Keyboard shortcuts are configurable in Settings.

New card content still autosaves, but automatic filename generation waits for title blur or leaving the card. A same-folder rename retains the editor instance and caret instead of remounting it. Popup cards expose Color, word count, path and board membership; backlinks remain at the bottom. Text color and highlight swatches share compact square geometry.

## Quick code and equation blocks

On a fresh body paragraph, type three backticks and Space to start editing a code block immediately. A language can follow the fence, for example `c++`, `c#`, `python` or `typescript`, before Space. The compact picker at the upper right changes the language and its syntax highlighting. Plain text disables coloring. Existing and unknown language labels remain in Markdown; merely opening a block does not rewrite it. Previews and the editor share theme-aware token colors. View blocks retain their separate UI.

Type `$$` and Space to create a block equation and open its LaTeX editor with a live preview. Empty equations also round-trip as ordinary fenced math. Inline math keeps its existing `$…$` shortcut. No source-mode or file-format migration is required. Text placements remain transparent; stored fill data is retained for future plugins.


## Focus, image rows and automatic height

Reading and editing use the same text lane and block spacing. Card previews retain the last edited content while the saved revision is loading; editor initialization also has a content fallback. The preview cache keeps 256 paths, with a 32k HTML ceiling for fetched entries and at most one larger edited draft. Checkbox geometry and checked colors use shared CSS, including empty final tasks in mixed lists. Inline code has a visible background; type `$x^2$` for editable inline math, and click the rendered formula to edit it.

A single remaining image is shown with ordinary image controls. Removing or extracting the other images saves a single-image layout rather than a one-item row. Existing imported one-item rows display as single images without rewriting their source merely on opening. Multi-image rows retain wrapping, horizontal/vertical alignment and gap controls, with readable option labels.

Complete HTML divs followed immediately by Markdown lists are separated for parsing. Editing can save the separating blank line; fenced HTML examples are preserved. Unknown HTML remains source-preserving.

Dragging the card resize corner horizontally keeps Auto height enabled. Vertical travel above 10 screen pixels deliberately switches to fixed height; this threshold does not shrink or expand with board zoom. Existing fixed-height cards remain fixed.

Native regressions live in `scripts/performance/card-feedback.cjs` and run through `npm run test:reader -- --retina` (add `--retained` for the experimental renderer). They compare text width, each block's position and height, checkbox colors and geometry, inline math typing, and visible-frame samples across five edit/save handoffs. Tests use disposable files, never personal workspaces.

## Selection and focus stability

The block menu applies **Turn into** to all selected blocks, including list items. Selected parents carry their descendants once; neighboring converted lists merge when their attributes agree. Conversion is one document update and one undo action. A stale menu never applies to a changed document, and schema validation rejects conversions that would lose unsupported structures.

Content refreshes compare parsed documents and replace only the changed range. Equivalent Markdown never resets selection. Card preview and editor occupy the same width, with the compact preview wrapping rule retained for automatic and fixed heights. Native checks compare content widths, block positions/heights and checkbox styles through focus, including classic scrollbar widths. These checks reduce selection-reset risk; the reported intermittent full-content Backspace deletion has not been independently reproduced.

## Literal Markdown syntax inside edited text

Empty bullet items remain lists through saving, preview, reopening and continued typing. Preserve trailing-space markers such as `- ` when parsing; literal escaped dashes and code examples keep their ordinary text meaning.

Formatted-editor paragraphs serialize leading heading, list, and setext/rule-like markers as literal Markdown text. For example, typing `# Test nested list` in a bullet saves an escaped `\#`, keeping it a paragraph when the saved draft is read back. Real heading and list nodes retain their semantic Markdown. Ordinary typing, saving, refresh, indent/outdent and reopening must never produce invalid editor nodes.

Markdown imports may start a list item with a heading or another block. The parser retains that content and supplies the empty leading paragraph required by the list-item schema; do not weaken the schema or discard the heading. Keep regressions for both literal typed prefixes and existing heading-containing lists, including nested bullets, numbered lists and checkboxes.

## Card wrapping

Card previews and visual editors share hanging-space wrapping, long-word breaks and ligature settings. Tight-list previews use paragraph text blocks like editable lists; generated newlines after explicit breaks do not add extra lines. Native checks compare the actual characters on every displayed line across narrow/fractional widths, automatic/fixed heights and overlay/classic scrollbars. `test:reader -- --card-only` runs those checks; `HEAVENS_DOOR_WRAP_FIXTURE` can supply a read-only Markdown reproduction. The `Some notes_1.md` reproduction also checks that its original compact preview wraps are retained.

The block menu's **Turn into…** submenu shows a check on the current supported block type (including heading level and list kind). A mixed block selection has no check. Conversion still applies to all selected blocks in one undoable operation; code blocks can also convert back to text or a list.


## Math and Mermaid source editing

Inline math (`$...$`), block math (`$$` fences), and fenced `mermaid` code blocks share the equation-style source popover. Source edits enter the normal card draft immediately and use its autosave, revision checks and undo history. Enter or Done finishes editing; Shift+Enter inserts a source newline. Escape, outside clicks, scrolling, window blur and document switches dismiss the popover without discarding edits. IME confirmation does not submit. Unchanged opening/closing does not write content.

Mermaid remains a standard code block in Markdown, including when its syntax is incomplete or invalid. Type a `mermaid` fence or select Mermaid in the code-language menu. Editing an empty newly typed Mermaid fence opens its source immediately. Previews and active editors use the same cached SVG image and spacing. Invalid syntax replaces the diagram with a local error; it never replaces or deletes the saved source.

The pinned official Mermaid library is a build dependency, bundled into local lazy renderer chunks; no CDN, CLI or network rendering service is used. Strict rendering produces a static SVG image, containing its CSS and disabling interactive callbacks/scripts/external image resources. Diagram themes follow the workspace light/dark appearance. A shared serial render queue prevents configuration races. Only visible diagrams request rendering, edits debounce rendering by 150 ms separately from immediate draft updates, and abandoned queued requests are skipped. The cache holds at most 64 results / 8 MiB. Sources over 50,000 characters, more than 500 edges, or results over the image budget show an error. Pan and zoom do not invalidate the SVG.

Run `npm run test:reader -- --diagram-only --retina` for actual offline flowchart/mindmap/sequence rendering, preview/editor geometry, source persistence on dismissal, keyboard creation, language conversion, light/dark appearance and zero rerenders during navigation. Markdown round-trip regressions are part of the standard test suite.


The 2026-11-11 uncached (`--dom`) Retina native check exercised 9,996 Text elements plus four Mermaid cards (10,000 elements). Mermaid render calls stayed at zero throughout hover, pan and zoom. Readable-zoom rAF p95 was 16.9–17.4 ms, but 2.4% overview p95 was 867–883 ms, so this is not a large-board performance acceptance pass. The separate mixed 10,000-element fixture hit GPU IOSurface allocation failures with and without Mermaid blocks. These are callback intervals and renderer diagnostics, not physical input-latency measurements. Reports remain under `.local/retained-check/mermaid-10k*`; the cache check does not establish performance for thousands of unique diagrams.


The cached-renderer run used 6,000 placements and 4,000 edges, including four Mermaid cards, at DPR 2 and 1710 × 1073 logical pixels. After cache warm-up, all six overview/readable hover, pan and zoom phases completed with rAF p95 of 17.1–17.5 ms and zero additional Mermaid renders. The four cards shared one diagram source, rendered once. Cached source previews also pass the native diagram check with `--retained`: readiness prevents placeholder snapshots, and data-URL SVG images are reused directly when cloning a card for a snapshot. These warm navigation results do not measure cold-start latency or thousands of unique complex diagrams.

## Editing boundaries

Choose **Equation** from the slash menu with /math or /latex. Left and Right move across inline math, including at the start of a line. **Turn into text** in the source popover keeps just the LaTeX. The same action in the formatting toolbar removes inline code formatting. For a fenced code block, quote or equation, choose **Turn into → Text** from the block grip. Use **Type before link** or **Type after link** in a link’s context menu for plain text at either boundary.

**Copy blocks** copies complete blocks. Paste into another card in the same window to rebase relative links and figures. Pasting into the title inserts a single line of text. Oversized figures shrink to the available width in reading and editing modes. Display scaling leaves the saved size and crop intact.
