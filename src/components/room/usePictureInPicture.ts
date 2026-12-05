"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

/**
 * "Pop out video": the browser's picture-in-picture for the first video inside `container`, a small
 * window that stays on top of your other tabs and windows (Chrome, Edge and Safari). `supported` is
 * false where the browser can't. The caller shows the button only while there's a video (not in
 * voice only, or with their camera off). It closes on its own if the video goes (say, the layout
 * changes).
 */
export function usePictureInPicture(container: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    // These events bubble from the video.
    const entered = () => setActive(true);
    const left = () => setActive(false);
    element.addEventListener("enterpictureinpicture", entered);
    element.addEventListener("leavepictureinpicture", left);
    return () => {
      element.removeEventListener("enterpictureinpicture", entered);
      element.removeEventListener("leavepictureinpicture", left);
    };
  }, [container]);

  // Not known on the server: the button appears once the page is running.
  const supported = useSyncExternalStore(
    noSubscription,
    () => document.pictureInPictureEnabled === true,
    () => false,
  );

  function toggle() {
    const video = container.current?.querySelector("video");
    if (!video) return;
    if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => {});
    else void video.requestPictureInPicture().catch(() => {});
  }

  return { supported, active, toggle };
}

function noSubscription(): () => void {
  return () => {};
}
