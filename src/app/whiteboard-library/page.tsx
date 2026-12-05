import type { Metadata } from "next";
import { LibraryHandoff } from "./LibraryHandoff";

export const metadata: Metadata = { title: "Add to your whiteboard library · Thanodi" };

/** Where libraries.excalidraw.com sends you after "Add to Excalidraw" (see `LIBRARY_RETURN_PATH`). */
export default function WhiteboardLibraryPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center bg-background p-6">
      <LibraryHandoff />
    </main>
  );
}
