import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import YAML from "yaml";
import raw from "../data/patterns.yaml?raw";
import { icon } from "./icon";

const categories = ["borders", "fill", "combined"] as const;
type Pattern = {
  name: string;
  image: string;
  category: (typeof categories)[number];
};
const patterns: Pattern[] = YAML.parse(raw);
const sections = categories.map((category) => ({
  category,
  items: patterns.filter((p) => p.category === category),
}));

const projects = import.meta.glob<string>("../data/patterns/*.tiles", {
  query: "?raw",
  import: "default",
});

export function Designs({
  close,
  load,
}: {
  close: () => void;
  load: (file: Pick<File, "name" | "text">) => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  async function open(name: string) {
    const filename = name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".tiles";
    const read = projects["../data/patterns/" + filename];
    setLoading(true);
    try {
      await load({
        name: filename,
        text: async () => {
          if (!read) throw new Error("No project is available for " + name);
          const data = await read();
          if (!dialog.current?.open)
            throw new DOMException("Closed", "AbortError");
          return data;
        },
      });
    } finally {
      setLoading(false);
    }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="designs"
      aria-labelledby="designs-title"
      onClose={close}
    >
      <header>
        <strong id="designs-title">Designs</strong>
        <small className="grow">{patterns.length} patterns</small>
        {icon("Close designs", X, () => dialog.current?.close())}
      </header>
      <p className="designNotice">
        The designs shown here come from the official Winckelmans catalogue. AI
        was used to recreate them as editable layouts, which may contain errors.
        Check the original design before ordering or laying tiles.
      </p>
      <div className="patternSections">
        {sections.map(({ category, items }) => (
          <section key={category} aria-labelledby={category}>
            <h2 id={category}>
              {category} <small>{items.length}</small>
            </h2>
            <div className={`patternGrid ${category}`}>
              {items.map(({ name, image }) => (
                <button
                  type="button"
                  key={image}
                  disabled={loading}
                  onClick={() => open(name)}
                >
                  <img src={`/patterns/${category}/${image}`} alt="" />
                  <span>{name.toLowerCase()}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </dialog>
  );
}
