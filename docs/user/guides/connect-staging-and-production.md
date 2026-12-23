# Connect Staging and Production

You host them. The tool reads them.

## 1. Deploy

Deploy the branch with your host (`staging`, or `main` for Production). Each API needs PostgreSQL, Valkey and the variables of its `.env.example`. Set `API_KEY` and `APPS_SECRET` too, empty there: without them, the routes they protect refuse every call. The application applies its migrations when it starts.

## 2. Make the admin key

Give every API of the environment the same `ADMIN_API_KEY`: `openssl rand -hex 32`. Keep it like a database password: whoever has it reads the data.

## 3. Add the environment

In the tool, give that key in **Admin key**, then, for each application, tick **Deployed in** and give its **Address**. Changing an address later asks for the key again. Use **Test the connection**, then save. Mark it as **protected**.

Nothing deploys it for you: deploy again with your host when the branch moves.

## Next

- [Environments](../environments.md)
