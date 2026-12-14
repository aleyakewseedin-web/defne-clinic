import enum


class Role(str, enum.Enum):
    CUSTOMER = "Customer"
    STAFF = "Staff"
    ADMINISTRATOR = "Administrator"


class BookingStatus(str, enum.Enum):
    CONFIRMED = "Confirmed"
    CANCELLED = "Cancelled"
    COMPLETED = "Completed"
    NOSHOW = "NoShow"


class QueueStatus(str, enum.Enum):
    WAITING = "Waiting"
    INSERVICE = "InService"
    DONE = "Done"
    LEFT = "Left"


class Weekday(int, enum.Enum):
    MONDAY = 0
    TUESDAY = 1
    WEDNESDAY = 2
    THURSDAY = 3
    FRIDAY = 4
    SATURDAY = 5
    SUNDAY = 6
