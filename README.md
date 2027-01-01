<img src="assets/icon.svg" width="44" height="44" alt="">

# Grainplan

Start with the wood you have. Lay out individual parts in 3D and get a cut sequence that respects the board count, grain and saw kerf. You can also edit a parametric bookcase. The drawing, cut list, agent responses and printout use the [same model](model.mjs). Everything runs locally without accounts or a package install.

![Desk riser assembled from four parts on a single board](docs/free-build.png)

## Start from a board

Use Node.js 24.2 or newer. Run `npm start` in this directory and open [the workshop](http://127.0.0.1:4173). Set `PORT` to choose another local port. Stop the server with Ctrl+C.

1. In **Free build**, enter usable length and width after squaring, quantity, actual thickness and measured saw kerf. A fresh tab starts with one 96″ × 12″ × ¾″ board and a ⅛″ kerf. Measure your stock. Enter 11¼″ if that is the actual width of a nominal 12″ board. **New build** clears the parts and keeps your stock settings.
2. Choose **Add part**, name it and enter finished dimensions. Length runs with the grain. Choose an orientation, then **Add part**. Close the editor with Esc or × to return to stock and parts. Each piece starts beside the last. Alternatively, **Split** crosscuts one whole board or rips it into equal strips after subtracting the separating kerfs. One ⅛″ crosscut through a 96″ board gives two equal panels measuring **47 15/16″ each**. The sizes stay fixed if you later change the stock.
3. Select a part in the drawing, stock map or cut list. Edit its size, orientation or position and press **Apply**. To line it up, choose another part, a face and alignment, then press **Place**. This sets the position once. Drag a part in X/Y or X/Z to move it. Nearby faces snap together. Hold Alt for just the 1 mm or 1/16″ grid. Drag empty space to orbit, scroll to zoom and double-click to reset.
4. Open **Cut guide**. Each step names the piece to cut and the two results. Measure from the left end for crosscuts or the top edge for rips on that particular blank. Kerf falls to the right or below. B numbers are intermediate blanks, P numbers are finished parts, and R numbers are offcuts after kerf. Blank and remainder numbers restart on each board. **Add as part** reuses an offcut's dimensions and recalculates the whole layout before you start checking off parts.
5. **Save** downloads a JSON design. **Open** restores it. Free build keeps the current draft and cut marks in the tab when session storage is available. Save a file before closing it. Drafts with overlaps or parts that won't fit can be saved. Resolve errors before printing plans or labels. Editing the design clears cut marks. Changing display units preserves them.

For a worked example choose **Try a one-board riser** with no parts. It sizes a top, two sides and a back rail to the current board. The default board yields a 36″ wide, 8¾″ tall, 12″ deep riser in five cuts. The largest remaining piece measures 43⅝″ × 7⅞″.

![Ordered cuts, blanks and finished part checklist](docs/board-guide.png)

### Local commands

The command bar accepts specific English instructions, one per submission in Free build. There is no AI chat. Bare numbers use the active units. Use explicit units on each length when mixing them. Try these on an empty build.

- `Use an 8ft x 1ft board`
- `Set thickness to 3/4 inch`
- `Set kerf to 1/8 inch`
- `Add a top 36" x 12"`
- `Add 2 sides 8" x 12"`
- `Move P1 to 0, 8", 0`
- `Remove P3`

Parts added by command start flat. Use the inspector to turn sides upright and place them. To divide a fresh board instead, use `Split into 3 equal pieces` or `Rip into 4 equal strips`.

### What the fit check covers

Free build supports up to 64 rectangular pieces, six right-angle orientations and 1–20 identical boards. The [planner](packing.mjs) tries several part orders and straight cuts across loose blanks. A full kerf is required for every trim. Parts keep their grain direction. The planner never adds stock. A partial layout shows what fit and flags remaining parts. A different cut order could still work. Waste counts blade loss and unused material on boards actually opened.

The model checks for overlaps. It permits disconnected pieces and does not design joints, account for defects or wood movement, or verify support and load capacity. Confirm those separately. Inch displays round to 1/64″ and metric displays to 0.001 mm. An ≈ marks rounding. Use the metric values in the cut guide for finer splits.

## Cedar nightstand

Open [the cedar workspace](http://127.0.0.1:4173/#cedar) after starting the workshop. The design buttons keep overall dimensions and material settings and reset the shelf clearance and side sweep. Choose a profile, then tune both values. **Front**, **Side** and **Top** give aligned views. **3D** resets the camera. Press **/** for commands such as `Set width to 14 inches` or `Set sweep to 2 inches`. On a phone, **Edit** jumps to the controls.

![Cedar nightstand workspace](docs/cedar.png)

| Design | Shape and storage |
| --- | --- |
| Cove | A waisted side with two feet and a scalloped charging shelf |
| Arch | A tall arch under each side and a high cubby |
| Ribbon | Curved sides and two shelves with opposing scoops. Allow for separate bracing. |
| Still | Straight sides and a low shelf for books |

The defaults are 14″ wide × 24″ tall × 11¼″ deep. Measure your space before buying. The stock calculation assumes a **finished, flat panel**. To use narrower aromatic cedar, allow extra width and length for jointing, glue-up, squaring, defects and milling to the measured thickness. Enter the usable panel dimensions after milling. The planner does not optimize a glue-up.

**Cut guide** breaks stock into rectangular blanks first. Keep the two outside side faces and top in sequence for a grain wrap when stock permits. Mark the front edges. The sides each get one 45° bevel at the top and the top gets one at each end. Keep the **outside long points** at the listed sizes. These cuts remove material inside the blanks. Stock usage is calculated before bevels and shaping.

**1:1 profiles** exports SVG outlines from the same geometry as the drawing. Print at actual size, verify the 100 mm line, and mirror the sides. The long axis in the SVG runs left to right with the front edge at the top of the page. The notch opens to the rear. The printable plans give shelf positions and the cable gap. Choose reinforcement, wood movement allowances, joinery and restraint before building. The rendered grain is illustrative. Only this template supports curved profiles and waterfall bevels.

## Open bookcase

Choose **Open bookcase** in the workspace menu to use the original parametric sheet project.

![Bookcase workshop in dark theme](docs/workshop.png)

1. Set outside width, height and depth, then choose the number of **interior** shelves. Press Enter or leave a field to apply. Use the measured panel thickness, usable sheet dimensions, available sheet count and actual blade kerf.
2. Drag to orbit, scroll to zoom and double-click to reset. Arrow keys rotate a focused drawing. Toggle dimensions, part IDs or the exploded view above the drawing. Select a cut-list row or panel to highlight the group and see shelf offsets. Overall dimensions apply to the assembled case.
3. Check **Sheet layout**. Each rectangle has a part ID. Grain runs along sheet length. The first number in a cut size follows the grain. Switch between mm and in without changing the plan. Inch labels round to 1/64″ and metric labels to 0.001 mm. An ≈ marks approximation. Focus an input for the underlying value.
4. **Save** downloads a plan JSON file. **Open** loads a saved plan. Save a file to keep the design after closing the tab. **Print plans** creates an assembly view, part list, offsets and individual sheet maps with cut coordinates. Choose PDF in the browser print dialog for a portable copy. Fix any errors before saving or printing. Undo and redo work across file opens.

### In the shop

**Before buying plywood**, expand **Ways to use fewer sheets** under Sheet usage. The planner checks one change at a time, using whole millimetres or sixteenths of an inch for width and depth. It also checks lower shelf counts. Each option shows the new sheet count and waste. Apply one if it suits the project, or leave the dimensions alone. Undo restores the old design. With the example, changing the width from 900 to 846 mm keeps all four interior shelves and fits one sheet instead of two.

**At the bench**, open **Sheet layout**. Each sheet lists how many strips to make, how many rips they require and the finished lengths in strip order. An edge fit uses the remaining material exactly. There is no final cut in that direction. The offcuts listed under the sheet already exclude the blade width. R numbers restart on each sheet. Very small offcuts are listed even when a map label would not fit.

**Print labels** makes cut-apart paper labels in sheet order. Each gives the part ID, source sheet and strip, grain direction, dimensions and, for shelves, the underside height from the bottom of the case. **Print plans** includes the checklist, cut origins and offcut sizes.

Check a part off when ready. Its rectangle turns green. While you have checked parts, the browser keeps the job in tab session storage, if available, so a reload can resume it. Switching units keeps marks. Changing dimensions, counts or kerf, opening a saved plan or choosing **Reset marks** clears them. The saved design never includes work progress. Suggestions hide once cutting starts.

### Describe or revise the case

The command bar recognizes local English commands. It has no AI chat or remote model. Try any of these.

- Build an open bookcase 900 mm wide, 1800 mm tall and 300 mm deep with 4 shelves
- Make it 36 1/2 inches wide with two shelves
- Add one shelf
- Make it 2 inches taller
- Use 3/4 inch plywood
- Set kerf to 1/8 inch
- Use 2 sheets, set sheet length to 2440 mm and sheet width to 1220 mm

Commands edit the current case. Omitted settings stay unchanged. Bare lengths use the current display unit. Specify units separately for each measurement. Use a decimal point, with no thousands separator. Unsupported or conflicting instructions leave the plan unchanged. A recognized edit can create an infeasible design. The workshop reports why and keeps it editable.

![One-sheet layout after editing width, thickness, shelf count and kerf](docs/layout.png)

### Construction assumptions

A1 and A2 are full-height left and right sides. B1 and B2 are the flush top and bottom. C1 is the lowest interior shelf. All horizontals fit between the sides with equal clear openings. Their length is the outside width minus twice the measured thickness. Each part is as deep as the case. There is no back, edging, toe kick or allowance for housed joints.

The layout assumes rectangular sheets of one thickness with usable square edges. It minimizes the number of equal-depth rip strips by trying mixes of the two cut lengths. It then packs strips across sheet width. Each separation consumes kerf. A factory-edge finish needs no trim. The planner conservatively reserves a full blade width for every other trim. Waste is the unused fraction of required sheets, including blade loss and reusable remnants. Spare sheets are excluded. Parts never rotate across grain. This is a rip-then-crosscut plan for this template, with no general nesting or defect avoidance.

A fit check only verifies geometric and stock constraints. The planner does **not** establish structural safety. Check actual dimensions, joinery, shelf loads, racking resistance and anchoring before building.

## Agent interface

Run `node cli.mjs` with one JSON object on stdin. Stdout is one JSON object. The **plan** field alone is the workshop file. Derived geometry is recomputed from it. The CLI writes no files. For example, create a plan and inspect it using Node and a shell.

```sh
echo '{"op":"create","patch":{"width":960,"shelves":2}}' | node cli.mjs > result.json
node -p 'JSON.stringify(require("./result.json").plan,null,2)' > case.grainplan.json
node -p 'JSON.stringify({op:"inspect",plan:require("./case.grainplan.json")})' | node cli.mjs
```

| op | Request fields besides op | Response |
| --- | --- | --- |
| nightstand | optional patch to cedar defaults | full |
| build | optional patch to Free build defaults | full |
| create | optional patch to bookcase defaults | full |
| inspect | plan | full |
| savings | plan | ok, errors, options |
| change | plan, patch with fields to replace | full |
| command | plan, text with a supported command | full |
| validate | plan | ok, errors |

### Nightstand files (version 3)

Run `echo '{"op":"nightstand","patch":{"design":"Ribbon"}}' | node cli.mjs`. The returned plan stores version, title, design, units, stockLength, stockWidth, quantity, thickness, kerf, width, height, depth, opening and sweep. Design is one of Cove, Arch, Ribbon and Still. Dimensions are in millimetres. The opening is the clear height between the shelf and top. Sweep is the maximum setback of the side's front edge.

The nightstand operation loads the selected preset before applying overrides. As in the other formats, change only replaces supplied fields. Each derived part has a profile of points in local length and width coordinates, plus bevels on the start or end of the outside face. The sheets and steps use the version 2 conventions. Unlike free parts, the mitered pieces meet along a diagonal within their overlapping blank envelopes.

### Free build files (version 2)

`echo '{"op":"build"}' | node cli.mjs` creates the default empty board plan. Supply a partial override in `patch` to start with different material or parts. Save just the returned `plan`. The following complete example has one part.

```json
{
  "version": 2, "title": "Shelf", "units": "in",
  "stockLength": 2438.4, "stockWidth": 304.8, "thickness": 19.05,
  "kerf": 3.175, "quantity": 1,
  "pieces": [
    {"id":"P1","name":"Shelf","length":609.6,"width":254,"axes":"xzy","x":0,"y":0,"z":0}
  ]
}
```

All file dimensions and positions are millimetres. For `change`, replace the entire `pieces` array when changing parts. Give each part a unique ID from P1 to P9999. Names and titles take 1–48 characters. The three distinct letters of `axes` name the world directions of grain length, width and thickness, in that order. XYZ positions mark the lower left front corner relative to the project origin and can range from −100000 to 100000 mm. X increases right, Y up and Z back.

Free build returns `unplaced` IDs and uses `sheets` for boards actually used. Each has `cuts`, `offcuts`, `kerfArea` and ordered `steps`. A step has `source` (Stock or a B label), `axis` (crosscut or rip), `at` (finished length or width from the source edge), `first` (left or top result) and `rest` (right or bottom result, null when consumed by the kerf). With no steps, the only part is the whole board. A partial layout or overlap returns `ok:false` and exit 1. Never cut from that preview. The bookcase-only `savings` operation returns no options for Free build.

### Bookcase files (version 1)

The default plan below shows all required fields. Unknown keys are rejected. Lengths in JSON are **always in millimetres**, even when units is `"in"`. Units only selects display and bare command input. Lengths range from 0.01 to 100000 mm except kerf, which ranges from 0 to 100 mm. Shelves must be an integer from 0 to 24 and quantity from 1 to 100.

```json
{
  "version": 1, "units": "mm",
  "width": 900, "height": 1800, "depth": 300,
  "shelves": 4, "thickness": 18, "kerf": 3.2,
  "stockLength": 2440, "stockWidth": 1220, "quantity": 2
}
```

A full response includes `ok`, `errors`, `plan`, `gap` (clear opening), `parts`, `sheets` and `waste` (0–1). Each part has `id,name,x,y,z,dx,dy,dz,length,width,thickness`. XYZ starts at the lower left front and increases right, up and back. The d-prefixed fields give extents. Each sheet has a `cuts` array with `id,x,y,length,width`. Sheet coordinates start at the upper left and increase right along grain and down across it.

Each sheet also gives the number of strips and rips, kerfArea in mm² and offcuts with the same coordinate system as cuts. Each cut includes a one-based strip number and a crosscut flag. False means its far end already lies at the sheet edge.

The savings operation checks the current plan and returns alternatives without changing it. Each option gives field, value (mm or count), sheets and waste. Use the field and value as a single change patch. When there are too few sheets, the original plan still returns exit 1 and any suggested changes must fit the available quantity. An empty options list means no tested single change qualifies.

Exit 0 means feasible. Exit 1 means invalid or infeasible. Inspect errors before using any result. An undersupplied plan still shows the sheets needed. Impossible cuts omit layouts and impossible geometry omits parts. Unavailable gap or waste is null. Malformed requests and unsupported commands return `ok:false` with errors and exit 2.

## Verification

`npm test` runs the geometry, command and CLI tests using only Node. The optional `npm run test:browser` uses Playwright Core and Chromium. Install them locally for testing or point `PLAYWRIGHT_PATH` at an existing absolute path to the Playwright Core index.mjs and `CHROME_PATH` at its Chromium executable. With `CAPTURE=1` the test also refreshes the screenshots in docs. It launches a temporary loopback server and tests edits, rotation, painted labels, feasibility, file round trips, print output and narrow viewports.
