# Leave the tool

The code is yours, and runs without the tool.

## 1. Take the code

Keep your remote repository, or download the code from the branch menu of the editor: a zip of the files, without the history.

## 2. Delete the project in the tool

Nothing in your applications calls the tool.

## 3. Remove what only served it

The admin API, in `apps/<app>/src/admin`, stays closed without an `ADMIN_API_KEY`. You can delete it.

Your rows stay in your own databases. Those of Dev are on the server of the tool: export what you need first.

## Next

- [Working on the code yourself](../your-code.md)
