"""
train_model.py
---------------
Generates a synthetic historical dataset (no need to buy/collect real data)
and trains a small RandomForest model that predicts a 'cooling_demand'
score (0 = no cooling needed, 1 = maximum cooling needed) from:
    temperature, humidity, occupancy, hour_of_day

This model plays the role of the "Edge AI Inference Engine" block.
Run this ONCE before starting edge_inference.py:
    python train_model.py
"""

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error
import joblib

RNG = np.random.default_rng(42)
N_SAMPLES = 5000


def generate_synthetic_dataset(n=N_SAMPLES) -> pd.DataFrame:
    hour = RNG.uniform(0, 24, n)
    temperature = 27 + 3 * np.sin((hour - 9) / 24 * 2 * np.pi) + RNG.normal(0, 1.0, n)
    humidity = 55 + 8 * np.sin((hour - 15) / 24 * 2 * np.pi) + RNG.normal(0, 3.0, n)
    occupancy = ((hour >= 9) & (hour <= 18) & (RNG.random(n) < 0.9)).astype(int)

    # Ground-truth rule used to LABEL the synthetic data (what the AI learns to approximate):
    # cooling demand rises with temperature, humidity and occupancy.
    cooling_demand = (
        0.12 * (temperature - 24)
        + 0.01 * (humidity - 50)
        + 0.25 * occupancy
        + RNG.normal(0, 0.05, n)
    )
    cooling_demand = np.clip(cooling_demand, 0, 1)

    return pd.DataFrame({
        "hour_of_day": hour,
        "temperature": temperature,
        "humidity": humidity,
        "occupancy": occupancy,
        "cooling_demand": cooling_demand,
    })


def main():
    df = generate_synthetic_dataset()
    features = ["hour_of_day", "temperature", "humidity", "occupancy"]
    X = df[features]
    y = df["cooling_demand"]

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    model = RandomForestRegressor(n_estimators=120, max_depth=8, random_state=42)
    model.fit(X_train, y_train)

    preds = model.predict(X_test)
    mae = mean_absolute_error(y_test, preds)
    print(f"[train_model] Test MAE: {mae:.4f}  (0 = perfect, scale is 0-1)")

    joblib.dump({"model": model, "features": features}, "edge_ai_model.pkl")
    print("[train_model] Saved trained model -> edge_ai_model.pkl")


if __name__ == "__main__":
    main()
