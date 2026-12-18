"use client";

import { IdentityProvider, useIdentity } from "@/lib/identity";
import { NavProvider, useNav } from "@/lib/nav";
import { WhoAreYou } from "@/components/shell/WhoAreYou";
import { TopBar } from "@/components/shell/TopBar";
import { Portal } from "@/components/Portal";
import { CodingSpace } from "@/components/coding/CodingSpace";
import { ContentSpace } from "@/components/content/ContentSpace";
import { WhiteboardSpace } from "@/components/whiteboard/WhiteboardSpace";
import { DriveSpace } from "@/components/drive/DriveSpace";
import { ProjectsSpace } from "@/components/projects/ProjectsSpace";
import { UploadPanel } from "@/components/drive/UploadPanel";
import { DriveUploadProvider } from "@/lib/driveUploads";

export default function Home() {
  return (
    <IdentityProvider>
      <NavProvider>
        {/* Above every space so Drive uploads keep going while the user moves around. */}
        <DriveUploadProvider>
          <Gate />
        </DriveUploadProvider>
      </NavProvider>
    </IdentityProvider>
  );
}

function Gate() {
  const { ready, me } = useIdentity();

  // Until people are loaded and localStorage has been read, render a neutral blank screen so
  // returning users never see a flash of the "Who are you?" gate.
  if (!ready) return <div className="min-h-dvh flex-1" aria-busy="true" />;
  if (!me) return <WhoAreYou />;
  return (
    <>
      <App />
      <UploadPanel />
    </>
  );
}

function App() {
  const { space } = useNav();

  // Every fresh load starts at the welcome portal until a space is picked.
  if (space === null) return <Portal />;

  // On desktop the app is locked to the viewport so each space fills the area under the top
  // bar and scrolls internally; mobile keeps normal page scrolling. The whiteboard is a
  // pan/zoom canvas, so it is locked at every size.
  const locked =
    space === "whiteboard"
      ? "h-dvh overflow-hidden"
      : "min-h-screen md:h-dvh md:min-h-0 md:overflow-hidden";

  return (
    <div className={`flex flex-1 flex-col ${locked}`}>
      <TopBar />
      <div className="flex min-h-0 flex-1 flex-col">
        {space === "projects" && <ProjectsSpace />}
        {space === "coding" && <CodingSpace />}
        {space === "content" && <ContentSpace />}
        {space === "whiteboard" && <WhiteboardSpace />}
        {space === "drive" && <DriveSpace />}
      </div>
    </div>
  );
}
