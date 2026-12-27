import YAML from "yaml";
import raw from "../data/tiles.yaml?raw";

export type Colour = {
  name: string;
  code: string;
  hex: string;
  speckled: boolean;
  decorated?: boolean;
  variation?: number;
};
export type Size = number | string;
type Catalogue = { formats: Record<string, Size[]>; colours: Colour[] };
export const { formats, colours }: Catalogue = YAML.parse(raw);

export function swatchUrl(c: Colour) {
  if (c.decorated) return `/swatches/decorated/${c.code}-${c.variation}.jpg`;
  return `/swatches/${c.speckled ? "speckled" : "plain"}/${c.code}.jpg`;
}
