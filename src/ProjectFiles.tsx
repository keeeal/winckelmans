import { useRef, useState } from "react";
import { Designs } from "./Designs";
import { FolderOpen, Save, LayoutGrid } from "lucide-react";
import { serialize, deserialize, type Project } from "./project";

type PickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle>;
};
const picker = window as PickerWindow;
function filename(name: string) {
  return (name.trim().replace(/\.tiles$/i, "") || "Untitled") + ".tiles";
}
type Props = { current: () => Project; restore: (project: Project) => void };
export function ProjectFiles({ current, restore }: Props) {
  const [gallery, showGallery] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("Untitled.tiles");
  const saved = useRef<Project | null>(null);
  function report(error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    window.alert(
      error instanceof Error
        ? error.message
        : "Unable to access this project file.",
    );
  }
  async function save() {
    try {
      if (!picker.showSaveFilePicker) {
        dialog.current?.querySelector("form")?.reset();
        dialog.current?.showModal();
        return;
      }
      const handle = await picker.showSaveFilePicker({
        suggestedName: filename(name),
        types: [
          {
            description: "Tile Studio project",
            accept: { "application/json": [".tiles"] },
          },
        ],
      });
      const project = current();
      const text = serialize(project);
      const stream = await handle.createWritable();
      await stream.write(text);
      await stream.close();
      saved.current = project;
      setName(handle.name);
    } catch (error) {
      report(error);
    }
  }
  function download(value: string) {
    const url = URL.createObjectURL(
      new Blob([serialize(current())], { type: "application/octet-stream" }),
    );
    const link = document.createElement("a");
    link.download = filename(value);
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setName(link.download);
    dialog.current?.close();
  }
  async function load(file: Pick<File, "name" | "text">) {
    try {
      const project = deserialize(await file.text());
      const existing = current();
      const dirty = saved.current
        ? existing.doc !== saved.current.doc ||
          existing.customs.length !== saved.current.customs.length
        : existing.doc.tiles.length ||
          existing.doc.lines.length ||
          existing.customs.length ||
          existing.doc.border !== "white";
      if (
        dirty &&
        !window.confirm(
          "Loading this file will replace your current design and custom tiles. Continue?",
        )
      )
        return;
      restore(project);
      saved.current = project;
      setName(file.name);
      showGallery(false);
    } catch (error) {
      report(error);
    }
  }
  return (
    <>
      <button className="designsButton" onClick={() => showGallery(true)}>
        <LayoutGrid size={16} /> Designs
      </button>
      {gallery && <Designs close={() => showGallery(false)} load={load} />}
      <button className="designsButton" onClick={save}>
        <Save size={16} />
        Save
      </button>
      <button className="designsButton" onClick={() => input.current?.click()}>
        <FolderOpen size={16} />
        Load
      </button>
      <input
        hidden
        type="file"
        ref={input}
        accept=".tiles,.json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void load(file);
        }}
      />
      {!picker.showSaveFilePicker && (
        <dialog ref={dialog} className="saveDialog">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              download(String(new FormData(e.currentTarget).get("filename")));
            }}
          >
            <h3>Save project</h3>
            <label>
              File name
              <input
                key={name}
                name="filename"
                defaultValue={name}
                required
                autoFocus
              />
            </label>
            <p>
              Your browser controls the download folder. To choose a location
              each time, enable “Always ask you where to save files” in your
              browser’s download settings.
            </p>
            <div>
              <button type="button" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button className="primary">Save</button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
