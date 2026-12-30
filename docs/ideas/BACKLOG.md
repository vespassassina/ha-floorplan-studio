# Backlog & Product Ideas

New ideas go here before being specced into `docs/PLAN.md`.

## Next Candidates

### Home Graph → Smart Automations & Diagnostics
- **Follow-me lighting & presence path automations:** Use the Home Graph (`src/core/home-graph.ts`) room-passage adjacency to generate one-click HA automations (e.g. predictive hallway lighting, adjacent-room pre-lighting on motion).
- **One-click security perimeter automation:** Automatically gather all exterior doors, windows, and locks on the Home Graph boundary to build an alarm / left-open notification automation.
- **RF / Wi-Fi / Zigbee signal & dead-zone heatmap:** Overlay AP/coordinator/router positions with wall attenuation (concrete vs drywall vs glass) to visualize signal strength and dead zones on the plan.
- **Export Home Graph to HA Assist / LLM context:** One-click copy of a compact spatial context JSON/prompt (`rooms, adjacency, devices per room`) so Home Assistant Assist / LLM voice agents understand the house topology.

### Real-Time Live Telemetry Overlays (Card)
- **Animated energy flow lines on the plan:** Subtle pulsing flow particles from rooftop solar panels to inverter/battery, EV charger, and high-wattage appliances directly on the 2D/3D house.
- **2D live sun-cast daylight shadows through windows:** Use `layout.north` + HA `sun.sun` azimuth/elevation to cast soft directional daylight pools through exterior windows in 2D mode.
- **One-tap Security Perimeter check mode:** Dim interior devices and highlight every exterior door, window, lock, and camera FOV cone in red/green.

### Import & Authoring Acceleration (Studio)
- **Apple RoomPlan / LiDAR USDZ & SweetHome3D import:** Import scanned room walls, doors, and windows straight into Studio.
- **Multi-select alignment & distribution toolbar:** Align left/center/right/top/middle/bottom, distribute evenly, and mirror/flip furniture or room groups in Studio.

### Maintenance
- **Card E2E full green:** Reconcile remaining legacy card layout assertions (`card-chrome`, `card-3d-framing`, `card.spec.ts` blueprint-default assertions).

## Shipped (S84–S160)
- S84–S87: Straighten walls, exact corner angle tool, multi-floor alignment, draggable Studio icon tool palette & Fullscreen mode.
- S88–S93: City/street lights, living hedges & multi-colour fences, carports/pergolas/awnings, garden houses/sheds, Roof floor with per-section ridge/hip & height, aerial/drone photo import.
- S139–S149: Light Scene Designer (2D & 3D, animated CW/CCW scenes, Hue-to-HA conversion, HA scene sync), Dreame vacuum live position & trails, multiple layouts/houses, Studio 9-language i18n.
- S150–S157: Resizable card windows, hierarchical window memory (`house -> floor -> area -> room -> device`), uniform 320 px width, border snapping, bidirectional docked border-following, snap guide lines, Dock presets, master lit-lights dimmer.
- S158–S160: Landing site polish (`site/index.html`), Energy & Solar dashboard strip, `View → North` compass (PR #36), CAD/SVG/OBJ/GeoJSON exporters (`File → Export as…`), Spatial & Semantic Home Graph + live `View → Graph overlay`.
