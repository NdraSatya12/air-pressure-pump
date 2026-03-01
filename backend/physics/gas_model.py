def update_pressure(P0, V0, V, model, gamma):
    if model == "adiabatic":
        return P0 * (V0 / V) ** gamma
    return P0 * (V0 / V)