# Put Your Dragon GLB Models Here

To load your own dragon automatically from your GitHub repo / GitHub Pages site:

1. Upload your `.glb` file into this folder (`public/models/`), for example:
   `public/models/dragon.glb`
2. Open `public/models/manifest.json` in GitHub and update it to:
   ```json
   {
     "default": "dragon.glb",
     "models": ["dragon.glb"]
   }
   ```
3. Commit the change. Scale Yard will automatically detect and load it in the open space!

If you add multiple `.glb` files to `models`, you can switch between them inside **Settings → Models**.
