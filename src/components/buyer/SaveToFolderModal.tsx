import { useEffect, useMemo, useState } from "react";
import { toast } from "@/lib/toast";
import { PhoneSheet, PhoneSheetBody, PhoneSheetFooter, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";
import {
  useSaved,
  closeSaveModal,
  saveToFolders,
  createFolder,
  ALL_SAVES_ID,
  type Folder,
} from "@/lib/savedStore";
import { Folder as FolderIcon, Plus, Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Global "Save to folder" modal. Opens whenever a product's bookmark is tapped
// (openSaveModal sets the pending product). Lives once, mounted in BuyerShell.
//
// ON A PHONE it is a bottom sheet (<PhoneSheet>) that rides on top of the keyboard
// (2026-10-14: typing a new folder's name, the name couldn't be seen). "Create new
// folder" comes first, so its field stays near the top of the list. Back closes it
// (2026-12-02; it used to leave the page).

const SaveToFolderModal = () => {
  const { pending, folders } = useSaved();
  const [selected, setSelected] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const open = pending !== null;

  // Reset local UI each time a new product opens the modal.
  useEffect(() => {
    if (open) { setSelected([]); setCreating(false); setNewName(""); }
  }, [open, pending?.id]);

  const pickable = useMemo<Folder[]>(() => folders, [folders]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const addFolder = () => {
    const name = newName.trim();
    if (!name) return;
    const id = createFolder(name);
    setSelected((s) => [...s, id]);
    setCreating(false);
    setNewName("");
  };

  const handleSave = () => {
    if (!pending) return;
    saveToFolders(pending, selected); // All Saves is always included by the store
    toast.success("Saved to wishlist", {
      description: "You can view saved products in your dashboard.",
      position: "top-center",
      duration: 1500,
    });
  };

  return (
    <PhoneSheet data-testid="save-to-folder" open={open} onOpenChange={(v) => { if (!v) closeSaveModal(); }} backCloses>
      <PhoneSheetHeader title="Save to folder" description={pending ? `Choose a folder for "${pending.name}"` : "Choose a folder"} />

      {/* Folder list, with "Create new folder" first so its field stays near the top */}
      <PhoneSheetBody className="space-y-2">
        {creating ? (
          <div className="flex items-center gap-2 rounded-xl border border-brand-buyer/40 px-2 py-2">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addFolder(); }}
              placeholder="Folder name"
              aria-label="New folder name"
              maxLength={60}
              enterKeyHint="done"
              className="flex-1 min-w-0 bg-transparent px-1.5 text-base md:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
            />
            <button onClick={addFolder} disabled={!newName.trim()} className="px-3 py-1.5 rounded-lg bg-brand-buyer text-white text-xs font-bold disabled:opacity-50">Add</button>
            <button onClick={() => { setCreating(false); setNewName(""); }} className="px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-500">Cancel</button>
          </div>
        ) : (
          <button
            onClick={() => setCreating(true)}
            className="w-full flex items-center gap-3 rounded-xl border border-dashed border-gray-300 px-3.5 py-3 text-left hover:border-brand-buyer/50 transition-colors"
          >
            <Plus className="w-4 h-4 text-brand-buyer" />
            <span className="text-sm font-medium text-brand-buyer">Create new folder</span>
          </button>
        )}

        {pickable.map((folder) => {
          const isAll = folder.id === ALL_SAVES_ID;
          const active = selected.includes(folder.id) || isAll; // All Saves always receives the item
          return (
            <button
              key={folder.id}
              onClick={() => { if (!isAll) toggle(folder.id); }}
              className={cn(
                "w-full flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors",
                active ? "border-brand-buyer bg-brand-buyer/5" : "border-gray-200 hover:border-gray-300",
                isAll && "opacity-90"
              )}
            >
              <FolderIcon className={cn("w-4 h-4 shrink-0", active ? "text-brand-buyer" : "text-gray-400")} />
              <span className="flex-1 text-sm font-medium text-gray-800" data-no-translate={isAll ? undefined : true}>{folder.name}</span>
              {active && <Check className="w-4 h-4 text-brand-buyer" />}
            </button>
          );
        })}
      </PhoneSheetBody>

      <PhoneSheetFooter>
        <button onClick={closeSaveModal} className="inline-flex items-center px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors">
          Cancel
        </button>
        <button onClick={handleSave} className="inline-flex items-center px-5 py-2 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors">
          Save
        </button>
      </PhoneSheetFooter>
    </PhoneSheet>
  );
};

export default SaveToFolderModal;
