# Page Replacement Arena

An interactive virtual memory simulator that compares FIFO, LRU (Least Recently Used), and Optimal page replacement algorithms side by side. Configure the number of memory frames, enter a page reference string, and inspect page hits, page faults, and hit ratios as the sequence runs.

## Controls

- **Memory Frames:** Choose between 2 and 6 frames.
- **Page Reference String:** Enter non-negative page numbers separated by commas or spaces.
- **Quick Preset:** Load a sample reference sequence.
- **Generate Random:** Create a random sequence of 14 references.
- **Apply Configuration:** Start a fresh comparison with the selected settings.
- **Step Forward / Step Backward:** Move through the reference string one page at a time.
- **Run All:** Execute the remaining references automatically.
- **Reset:** Return all algorithms to the initial empty memory state.
- **Playback Speed:** Change the automatic execution speed.

## Run locally

Open `index.html` in a modern web browser. No build step or server is required.

## GitHub Pages

Upload `index.html`, `style.css`, `script.js`, and `README.md` to the root of a GitHub repository. In the repository settings, open **Pages**, choose the deployment source, and publish the site. All project assets use relative paths.
