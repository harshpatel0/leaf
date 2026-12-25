"""Reads and writes Leaf's saved store (MMKV) on an emulator with root. Used by pose.py."""
import json
import struct
import zlib


def _varint(data, at):
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, at


def _number(value):
    out = bytearray()
    while value > 127:
        out.append(value & 127 | 128)
        value >>= 7
    out.append(value)
    return bytes(out)


def read(store, meta):
    """What's saved, by name. Later entries replace earlier ones; an empty one was removed."""
    size = struct.unpack('<I', meta[28:32])[0]
    data = store[4:4 + size]
    if zlib.crc32(data) != struct.unpack('<I', meta[:4])[0]:
        raise ValueError('The store and its checksum differ: stop Leaf before copying them')
    _, at = _varint(data, 0)
    saved = {}
    while at < size:
        length, at = _varint(data, at)
        name, at = data[at:at + length].decode(), at + length
        length, at = _varint(data, at)
        value, at = data[at:at + length], at + length
        if value:
            saved[name] = value[_varint(value, 0)[1]:].decode()
        else:
            saved.pop(name, None)
    return saved


def write(saved, meta):
    """The two files' bytes for these values."""
    entries = b''
    for name, value in saved.items():
        text = value.encode()
        text = _number(len(text)) + text
        entries += _number(len(name)) + name.encode() + _number(len(text)) + text
    data = b'\xff\xff\xff\x07' + entries
    crc = zlib.crc32(data)
    pages = (len(data) + 4) // 4096 + 1
    size = 4096
    while size < pages * 4096 * 2:
        size *= 2
    store = (struct.pack('<I', len(data)) + data).ljust(size, b'\0')
    # checksum, version, sequence, a key that isn't used, size, and the same two as last agreed.
    head = struct.pack('<III', crc, struct.unpack('<I', meta[4:8])[0], struct.unpack('<I', meta[8:12])[0] + 1)
    return store, (head + meta[12:28] + struct.pack('<III', len(data), len(data), crc)).ljust(len(meta), b'\0')
