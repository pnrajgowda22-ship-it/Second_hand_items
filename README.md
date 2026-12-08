# Second Hand Market

The project is split into two clear parts:

- `frontend/` contains the React website, pages, styles, and Vite configuration.
- `backend/` contains the Node.js API and MongoDB data models/operations.
- `dev.js` starts both the API and website together.

## Run the project

First, create a MongoDB database (MongoDB Atlas or local MongoDB). Copy `.env.example` to `.env` and put your database connection string in `MONGODB_URI`. Keep `.env` private and do not share it.

The backend imports any existing records from `backend/data/market.json` into MongoDB once when the target collections are empty.

Open a terminal in this folder and run:

```bash
npm install
npm run dev
```

Open the Vite URL shown in the terminal, usually `http://localhost:5173`.

After MongoDB connects, demo accounts for a fresh database are:

- Admin: username `admin`, password `admin123`
- Marketplace user: username `user`, password `user123`

If the database already has users, existing credentials stay in effect. The demo accounts are for local learning only. Change the credentials and add production security before deploying publicly.
