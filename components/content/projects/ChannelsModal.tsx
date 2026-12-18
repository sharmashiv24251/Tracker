"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { HoldButton } from "@/components/ui/HoldButton";
import { ChannelGlyph } from "./PlacementPicker";

type Project = FunctionReturnType<typeof api.projects.listWithChannels>[number];

/** Colours a project dot cycles through when clicked (matches the backend palette). */
const COLORS = ["#5c6ce0", "#e5484d", "#1a9e6f", "#c8760a", "#0891b2", "#a855f7", "#d6409f", "#65a30d"];

/**
 * Projects and their channels, from the Content space. Projects are shared with the Software
 * board and the Projects space; deleting one lives on its page in Projects.
 */
export function ChannelsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const projects = useQuery(api.projects.listWithChannels);
  const createProject = useMutation(api.projects.create);
  const removeChannel = useMutation(api.channels.remove);

  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const addProject = async () => {
    const name = newName.trim();
    if (!name) return;
    setError(null);
    try {
      await createProject({ name });
      setNewName("");
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^.*Uncaught Error: /, "").split("\n")[0] : "Couldn't add");
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Projects & channels" maxWidthClassName="max-w-md" z={60}>
      <div className="p-4">
        <p className="mb-3 px-1 text-[12.5px] leading-relaxed text-muted">
          The same projects as the Software board and the Projects space. Add the channels each
          one posts to, like Instagram or X.
        </p>
        <div className="space-y-3">
          {projects?.map((project) => (
            <ProjectGroup
              key={project._id}
              project={project}
              onDeleteChannel={(channel) => void removeChannel({ id: channel._id })}
            />
          ))}
          {projects === undefined && <p className="px-1 py-3 text-[13px] text-muted">Loading…</p>}
        </div>

        <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
          <Plus size={14} className="shrink-0 text-muted" />
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addProject();
              }
            }}
            placeholder="New project name…"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"
          />
          <Button size="sm" variant="secondary" onClick={() => void addProject()}>
            Add
          </Button>
        </div>
        {error && <p className="mt-2 px-1 text-[12px] text-danger">{error}</p>}
      </div>
    </Modal>
  );
}

function ProjectGroup({
  project,
  onDeleteChannel,
}: {
  project: Project;
  onDeleteChannel: (channel: Doc<"channels">) => void;
}) {
  const renameProject = useMutation(api.projects.update);
  const setColor = useMutation(api.projects.setColor);
  const createChannel = useMutation(api.channels.create);
  const [newChannel, setNewChannel] = useState("");

  const cycleColor = () => {
    const i = COLORS.indexOf(project.color.toLowerCase());
    void setColor({ id: project._id, color: COLORS[(i + 1) % COLORS.length] });
  };

  const addChannel = async () => {
    const name = newChannel.trim();
    if (!name) return;
    setNewChannel("");
    await createChannel({ projectId: project._id, name });
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-1.5">
      <div className="group flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-hover">
        <button
          type="button"
          onClick={cycleColor}
          title="Change colour"
          aria-label="Change colour"
          className="flex size-5 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-surface"
        >
          <span className="size-2.5 rounded-full" style={{ background: project.color }} />
        </button>
        <InlineName
          value={project.name}
          onSave={(name) => void renameProject({ id: project._id, name })}
          className="font-semibold"
        />
      </div>

      <div className="mt-0.5 space-y-0.5 pl-4">
        {project.channels.map((channel) => (
          <ChannelRow key={channel._id} channel={channel} onDelete={() => onDeleteChannel(channel)} />
        ))}
        <div className="flex items-center gap-2 rounded-lg px-1.5 py-1">
          <Plus size={13} className="shrink-0 text-muted" />
          <input
            value={newChannel}
            onChange={(e) => setNewChannel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addChannel();
              }
            }}
            onBlur={() => void addChannel()}
            placeholder="Add channel, e.g. Instagram"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"
          />
        </div>
      </div>
    </div>
  );
}

function ChannelRow({ channel, onDelete }: { channel: Doc<"channels">; onDelete: () => void }) {
  const rename = useMutation(api.channels.rename);
  return (
    <div className="group flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-hover">
      <span className="flex size-[13px] shrink-0 items-center justify-center">
        <ChannelGlyph name={channel.name} size={13} />
      </span>
      <InlineName value={channel.name} onSave={(name) => void rename({ id: channel._id, name })} />
      <HoldButton
        onConfirm={onDelete}
        variant="quiet"
        size="icon"
        aria-label={`Hold to delete ${channel.name}`}
        title="Hold to delete. Its references and to-dos stay in the project."
        className="size-6! shrink-0 rounded-md sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
      >
        <Trash2 size={14} />
      </HoldButton>
    </div>
  );
}

/** Text input that saves on blur / Enter and follows renames made elsewhere. */
function InlineName({
  value,
  onSave,
  className = "",
}: {
  value: string;
  onSave: (name: string) => void;
  className?: string;
}) {
  const [name, setName] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setName(value);
  }

  return (
    <input
      value={name}
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          setName(value);
        }
      }}
      onBlur={() => {
        const trimmed = name.trim();
        if (trimmed && trimmed !== value) onSave(trimmed);
        else setName(value);
      }}
      className={`min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none ${className}`}
    />
  );
}
