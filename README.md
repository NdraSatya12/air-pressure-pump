# Bottle Balloon Simulation

Simulasi fisik botol bertekanan dengan balon di bagian atas, air keluar melalui pipa.  
Menggunakan backend FastAPI (Python) untuk perhitungan fisika, dan frontend HTML/CSS/JS untuk visualisasi.

## Cara Menjalankan

### Backend
1. Masuk ke folder `backend`
2. Buat virtual environment: `python -m venv venv`
3. Aktifkan: `source venv/bin/activate` (Linux/Mac) atau `venv\Scripts\activate` (Windows)
4. Install dependensi: `pip install fastapi uvicorn pydantic`
5. Jalankan: `uvicorn main:app --reload --port 8000`

### Frontend
- Buka folder `frontend`, lalu jalankan `index.html` menggunakan Live Server (VS Code) atau server web lokal.
- Pastikan backend berjalan di `http://localhost:8000`.

## Teknologi
- Backend: Python, FastAPI, Pydantic
- Frontend: HTML, CSS, JavaScript, Chart.js, SheetJS