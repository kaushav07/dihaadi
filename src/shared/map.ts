import cities from "../../data/map/cities.json";
import stations from "../../data/map/stations.json";
import walkingLinks from "../../data/map/walking-links.json";
import { type NcrMap, NcrMapSchema } from "./schema/map";

const lineFiles = import.meta.glob<unknown>("../../data/map/lines/*.json", { eager: true, import: "default" });
const areaFiles = import.meta.glob<unknown[]>("../../data/map/areas/*.json", { eager: true, import: "default" });
const hubFiles = import.meta.glob<unknown[]>("../../data/map/hubs/*.json", { eager: true, import: "default" });

/** The NCR Map: every file in `data/map/`, validated against the schema. Throws if the data is invalid. */
export const ncrMap: NcrMap = NcrMapSchema.parse({
  cities,
  stations,
  lines: Object.values(lineFiles),
  walkingLinks,
  areas: Object.values(areaFiles).flat(),
  hubs: Object.values(hubFiles).flat(),
});
