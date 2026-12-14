from datetime import datetime
from pydantic import BaseModel, ConfigDict


class SlotResponse(BaseModel):
    start_time: datetime
    end_time: datetime
    duration_minutes: int
    staff_id: int
    staff_name: str
    service_id: int
    service_name: str
    formatted_time: str

    model_config = ConfigDict(from_attributes=True)
