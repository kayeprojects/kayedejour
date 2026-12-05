import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NoteGrid } from '../NoteGrid';

const mockNotes = [
  {
    id: '1',
    title: 'First Note',
    content: '<p>First content</p>',
    date: '2023-06-15T10:30:00.000Z',
    folder: 'Work',
    images: []
  },
  {
    id: '2',
    title: 'Second Note',
    content: '<p>Second content</p>',
    date: '2023-06-14T10:30:00.000Z',
    folder: 'Personal',
    images: []
  }
];

describe('NoteGrid', () => {
  it('renders without crashing', () => {
    expect(() => render(
      <NoteGrid
        notes={mockNotes}
        onNoteClick={() => {}}
        onNewNote={() => {}}
      />
    )).not.toThrow();
  });

  it('renders the grid container and all note cards', () => {
    render(
      <NoteGrid
        notes={mockNotes}
        onNoteClick={() => {}}
        onNewNote={() => {}}
      />
    );

    expect(screen.getByTestId('note-grid')).toBeInTheDocument();
    expect(screen.getByText('First Note')).toBeInTheDocument();
    expect(screen.getByText('Second Note')).toBeInTheDocument();
  });

  it('calls onNoteClick with the clicked note', () => {
    const handleNoteClick = vi.fn();
    render(
      <NoteGrid
        notes={mockNotes}
        onNoteClick={handleNoteClick}
        onNewNote={() => {}}
      />
    );

    fireEvent.click(screen.getByText('Second Note'));
    expect(handleNoteClick).toHaveBeenCalledWith(mockNotes[1]);
  });

  it('calls onNewNote when clicking New entry', () => {
    const handleNewNote = vi.fn();
    render(
      <NoteGrid
        notes={mockNotes}
        onNoteClick={() => {}}
        onNewNote={handleNewNote}
      />
    );

    fireEvent.click(screen.getByText('New entry'));
    expect(handleNewNote).toHaveBeenCalledTimes(1);
  });

  it('renders empty state when notes array is empty', () => {
    render(
      <NoteGrid
        notes={[]}
        onNoteClick={() => {}}
        onNewNote={() => {}}
      />
    );

    expect(screen.getByText(/Nothing here yet/i)).toBeInTheDocument();
  });

  it('renders search empty state and triggers onClearSearch', () => {
    const onClearSearch = vi.fn();
    render(
      <NoteGrid
        notes={[]}
        onNoteClick={() => {}}
        onNewNote={() => {}}
        searchQuery="missing-term"
        onClearSearch={onClearSearch}
      />
    );

    expect(screen.getByText(/No entries match/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Clear search'));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });
});
