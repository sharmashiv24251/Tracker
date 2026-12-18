"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { ProjectGlyph } from "./CampaignPicker";

type Campaign = FunctionReturnType<typeof api.campaigns.list>[number];

/** Colours a campaign dot cycles through when clicked (matches the backend palette). */
const COLORS = ["#e5484d", "#5c6ce0", "#1a9e6f", "#c8760a", "#a855f7", "#0891b2", "#d6409f", "#65a30d"];

type PendingDelete =
  | { kind: "campaign"; campaign: Campaign }
  | { kind: "project"; campaign: Campaign; project: Doc<"campaignProjects"> };

/** Add / rename / delete campaigns and the projects inside them. */
export function CampaignsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const campaigns = useQuery(api.campaigns.list);
  const createCampaign = useMutation(api.campaigns.create);
  const removeCampaign = useMutation(api.campaigns.remove);
  const removeProject = useMutation(api.campaigns.removeProject);

  const [newName, setNewName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const addCampaign = async () => {
    const name = newName.trim();
    if (!name) return;
    setNewName("");
    await createCampaign({ name });
  };

  return (
    <Modal open={open} onClose={onClose} title="Campaigns" maxWidthClassName="max-w-md" z={60}>
      <div className="p-4">
        <div className="space-y-3">
          {campaigns?.map((campaign) => (
            <CampaignGroup
              key={campaign._id}
              campaign={campaign}
              onDelete={() => setPendingDelete({ kind: "campaign", campaign })}
              onDeleteProject={(project) =>
                setPendingDelete({ kind: "project", campaign, project })
              }
            />
          ))}
          {campaigns?.length === 0 && (
            <p className="px-1 py-3 text-[13px] text-muted">
              No campaigns yet. Add one below — e.g. a product or brand you create content for.
            </p>
          )}
          {campaigns === undefined && (
            <p className="px-1 py-3 text-[13px] text-muted">Loading…</p>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
          <Plus size={14} className="shrink-0 text-muted" />
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addCampaign();
              }
            }}
            placeholder="New campaign name…"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"
          />
          <Button size="sm" variant="secondary" onClick={() => void addCampaign()}>
            Add
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === "campaign") {
            void removeCampaign({ id: pendingDelete.campaign._id });
          } else {
            void removeProject({ id: pendingDelete.project._id });
          }
        }}
        title={
          pendingDelete?.kind === "project"
            ? `Delete "${pendingDelete.project.name}"?`
            : `Delete "${pendingDelete?.campaign.name}"?`
        }
        description={
          pendingDelete?.kind === "project"
            ? `References and to-dos in this project stay in ${pendingDelete.campaign.name}, just without a project. Nothing else is deleted.`
            : "Its projects are removed. References and to-dos filed under it are kept and become Unsorted."
        }
      />
    </Modal>
  );
}

function CampaignGroup({
  campaign,
  onDelete,
  onDeleteProject,
}: {
  campaign: Campaign;
  onDelete: () => void;
  onDeleteProject: (project: Doc<"campaignProjects">) => void;
}) {
  const updateCampaign = useMutation(api.campaigns.update);
  const createProject = useMutation(api.campaigns.createProject);
  const [newProject, setNewProject] = useState("");

  const cycleColor = () => {
    const i = COLORS.indexOf(campaign.color.toLowerCase());
    void updateCampaign({ id: campaign._id, color: COLORS[(i + 1) % COLORS.length] });
  };

  const addProject = async () => {
    const name = newProject.trim();
    if (!name) return;
    setNewProject("");
    await createProject({ campaignId: campaign._id, name });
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
          <span className="size-2.5 rounded-full" style={{ background: campaign.color }} />
        </button>
        <InlineName
          value={campaign.name}
          onSave={(name) => void updateCampaign({ id: campaign._id, name })}
          className="font-semibold"
        />
        <DeleteButton label="Delete campaign" onClick={onDelete} />
      </div>

      <div className="mt-0.5 space-y-0.5 pl-4">
        {campaign.projects.map((project) => (
          <ProjectRow key={project._id} project={project} onDelete={() => onDeleteProject(project)} />
        ))}
        <div className="flex items-center gap-2 rounded-lg px-1.5 py-1">
          <Plus size={13} className="shrink-0 text-muted" />
          <input
            value={newProject}
            onChange={(e) => setNewProject(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addProject();
              }
            }}
            onBlur={() => void addProject()}
            placeholder="Add project, e.g. Instagram content"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"
          />
        </div>
      </div>
    </div>
  );
}

function ProjectRow({
  project,
  onDelete,
}: {
  project: Doc<"campaignProjects">;
  onDelete: () => void;
}) {
  const updateProject = useMutation(api.campaigns.updateProject);
  return (
    <div className="group flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-hover">
      <span className="flex size-[13px] shrink-0 items-center justify-center">
        <ProjectGlyph name={project.name} size={13} />
      </span>
      <InlineName
        value={project.name}
        onSave={(name) => void updateProject({ id: project._id, name })}
      />
      <DeleteButton label="Delete project" onClick={onDelete} />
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

function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="shrink-0 rounded-md p-1 text-muted transition-opacity hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
    >
      <Trash2 size={14} />
    </button>
  );
}
