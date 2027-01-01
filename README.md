<img src="assets/icon.svg" width="44" height="44" alt="">

# Grainplan

Plan an open birch plywood bookcase locally. The interactive drawing, cut list, stock layout, agent responses and printout all use [the same geometry and cutting model](model.mjs). No accounts, network services or package installation required.

![Grainplan workshop in dark theme](docs/workshop.png)

## Start a project

Use Node.js 24.2 or newer. In this directory run `npm start` and open [the workshop](http://127.0.0.1:4173). Set `PORT` to choose another local port. Stop the server with Ctrl+C.

1. Set outside width, height and depth, then choose the number of **interior** shelves. Press Enter or leave a field to apply. Use the measured panel thickness, usable sheet dimensions, available sheet count and actual blade kerf.
2. Drag to orbit, scroll to zoom and double-click to reset. Arrow keys rotate a focused drawing. Toggle dimensions, part IDs or the exploded view above the drawing. Select a cut-list row or panel to highlight the group and see shelf offsets. Overall dimensions apply to the assembled case.
3. Check **Sheet layout**. Each rectangle has a part ID. Grain runs along sheet length. The first number in a cut size follows the grain. Switch between mm and in without changing the plan. Inch labels round to 1/64″ and metric labels to 0.001 mm. An ≈ marks approximation. Focus an input for the underlying value.
4. **Save** downloads a plan JSON file. **Open** loads a saved plan. Save a file to keep the design after closing the tab. **Print plans** creates an assembly view, part list, offsets and individual sheet maps with cut coordinates. Choose PDF in the browser print dialog for a portable copy. Fix any errors before saving or printing. Undo and redo work across file opens.

## In the shop

**Before buying plywood**, expand **Ways to use fewer sheets** under Sheet usage. The planner checks one change at a time, using whole millimetres or sixteenths of an inch for width and depth. It also checks lower shelf counts. Each option shows the new sheet count and waste. Apply one if it suits the project, or leave the dimensions alone. Undo restores the old design. With the example, changing the width from 900 to 846 mm keeps all four interior shelves and fits one sheet instead of two.

**At the bench**, open **Sheet layout**. Each sheet lists how many strips to make, how many rips they require and the finished lengths in strip order. An edge fit uses the remaining material exactly. There is no final cut in that direction. The offcuts listed under the sheet already exclude the blade width. R numbers restart on each sheet. Very small offcuts are listed even when a map label would not fit.

**Print labels** makes cut-apart paper labels in sheet order. Each gives the part ID, source sheet and strip, grain direction, dimensions and, for shelves, the underside height from the bottom of the case. **Print plans** includes the checklist, cut origins and offcut sizes.

Check a part off when ready. Its rectangle turns green. While you have checked parts, the browser keeps the job in tab session storage, if available, so a reload can resume it. Switching units keeps marks. Changing dimensions, counts or kerf, opening a saved plan or choosing **Reset marks** clears them. The saved design never includes work progress. Suggestions hide once cutting starts.

## Describe or revise the case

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

## Construction assumptions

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
| create | optional patch with overrides to defaults | full |
| inspect | plan | full |
| savings | plan | ok, errors, options |
| change | plan, patch with fields to replace | full |
| command | plan, text with a supported command | full |
| validate | plan | ok, errors |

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
