import YAML from "yaml";
import raw from "../data/tiles.yaml?raw";

export type Colour = {
  name: string;
  code: string;
  hex: string;
  speckled: boolean;
};
export type Size = number | string;
type Catalogue = { formats: Record<string, Size[]>; colours: Colour[] };
export const { formats, colours }: Catalogue = YAML.parse(raw);
