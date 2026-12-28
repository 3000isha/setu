import os

# SQLite for quick local runs; set DATABASE_URL to a PostgreSQL URL for real use, e.g.
# postgresql+psycopg://daansetu:secret@localhost:5432/daansetu
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./daansetu.db")
