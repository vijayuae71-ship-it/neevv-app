/** The 3D libraries are large, so they are fetched only when a 3D view opens. Each is fetched once; after a failure the next view tries again. */
const loads: Record<string, Promise<void> | undefined> = {};

function script(src: string, module = false): Promise<void> {
  return (loads[src] ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    if (module) el.type = 'module';
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => { el.remove(); loads[src] = undefined; reject(new Error('The 3D library did not load')); };
    document.head.appendChild(el);
  }));
}

/** three.js with its OrbitControls. */
export async function loadThree(): Promise<any> {
  await script('/vendor/three-0.128.0/three-with-orbit.js');
  return (window as any).THREE;
}

/** Google's <model-viewer>, for the view in the person's own room. */
export const loadModelViewer = () => script('https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js', true);
