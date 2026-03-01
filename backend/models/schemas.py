from pydantic import BaseModel


class SimulationInput(BaseModel):
    pressure_atm: float = 1.2
    volume_air_cm3: float = 300.0
    water_height_cm: float = 15.0
    pipe_diameter_cm: float = 0.5
    pipe_length_cm: float = 10.0
    gas_model: str = "isotermal"
    fluid: str = "water"
    custom_rho: float | None = None
    custom_mu: float | None = None
    dt: float = 0.02
    total_time: float = 10.0